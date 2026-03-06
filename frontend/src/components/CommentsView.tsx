import { useState } from 'react';
import { Comment, DiffFile } from '../types';

interface Props {
  comments: Comment[];
  files: DiffFile[];
  onEdit: (id: string, body: string) => void;
  onDelete: (id: string) => void;
}

function diffLineClass(char: string): string {
  if (char === '+') return 'bg-green-50 text-green-800';
  if (char === '-') return 'bg-red-50 text-red-800';
  return 'bg-white text-gray-700';
}

export default function CommentsView({ comments, files, onEdit, onDelete }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');

  if (comments.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-gray-400 pt-20">
        No comments yet. Select lines in the Diff tab to add comments.
      </div>
    );
  }

  // Find hunk header for each comment (for context display)
  const fileMap = new Map<string, DiffFile>();
  for (const f of files) {
    fileMap.set(f.newPath || f.oldPath, f);
  }

  function getHunkHeader(comment: Comment): string {
    const file = fileMap.get(comment.file);
    if (!file) return '';
    for (const hunk of file.hunks) {
      const hunkEnd = hunk.lineNumberStart + hunk.lines.length - 1;
      if (comment.startLine >= hunk.lineNumberStart && comment.startLine <= hunkEnd) {
        return hunk.header;
      }
    }
    return '';
  }

  // Group comments by file, preserving order
  const byFile = new Map<string, Comment[]>();
  for (const c of comments) {
    if (!byFile.has(c.file)) byFile.set(c.file, []);
    byFile.get(c.file)!.push(c);
  }

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-8">
      {Array.from(byFile.entries()).map(([fileName, fileComments]) => (
        <div key={fileName}>
          <h3 className="font-mono text-sm font-semibold text-gray-600 mb-3 flex items-center gap-2">
            <span className="text-gray-400">//</span>
            {fileName}
          </h3>
          <div className="space-y-4">
            {fileComments.map(comment => {
              const hunkHeader = getHunkHeader(comment);
              const isEditing = editing === comment.id;

              return (
                <div key={comment.id} className="border border-gray-200 rounded-lg overflow-hidden shadow-sm">
                  {/* Diff context */}
                  <div className="font-mono text-xs">
                    {hunkHeader && (
                      <div className="px-3 py-0.5 bg-blue-50 text-blue-600 border-b border-blue-100">
                        {hunkHeader}
                      </div>
                    )}
                    {comment.diffLines.map((line, i) => (
                      <div key={i} className={`px-3 py-0.5 ${diffLineClass(line[0])}`}>
                        {line}
                      </div>
                    ))}
                  </div>

                  {/* Comment */}
                  <div className="bg-white border-t border-gray-100 p-3">
                    {isEditing ? (
                      <>
                        <textarea
                          autoFocus
                          className="w-full p-2 border border-gray-300 rounded text-sm resize-none focus:outline-none focus:ring-1 focus:ring-blue-400"
                          rows={3}
                          value={editBody}
                          onChange={e => setEditBody(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                              onEdit(comment.id, editBody.trim());
                              setEditing(null);
                            }
                            if (e.key === 'Escape') setEditing(null);
                          }}
                        />
                        <div className="flex gap-2 mt-2">
                          <button
                            onClick={() => { onEdit(comment.id, editBody.trim()); setEditing(null); }}
                            className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm"
                          >
                            Save
                          </button>
                          <button
                            onClick={() => setEditing(null)}
                            className="px-3 py-1 text-gray-600 hover:text-gray-800 text-sm"
                          >
                            Cancel
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <p className="text-sm text-gray-800 whitespace-pre-wrap">{comment.body}</p>
                        <div className="flex gap-3 mt-2">
                          <button
                            onClick={() => { setEditing(comment.id); setEditBody(comment.body); }}
                            className="text-xs text-blue-600 hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => onDelete(comment.id)}
                            className="text-xs text-red-600 hover:underline"
                          >
                            Delete
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
