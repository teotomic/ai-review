import { useState } from 'react';
import { Comment, DiffFile, FileComment, ReviewInfo } from '../types';

interface Props {
  comments: Comment[];
  files: DiffFile[];
  fileComments: Record<string, FileComment[]>;
  base: string;
  target: string;
  info: ReviewInfo;
  onClose: () => void;
}

function formatDiffComments(comments: Comment[], files: DiffFile[]): string {
  if (comments.length === 0) return '';

  const fileMap = new Map<string, DiffFile>();
  for (const f of files) {
    fileMap.set(f.newPath || f.oldPath, f);
  }

  const parts: string[] = [];
  for (const comment of comments) {
    const file = fileMap.get(comment.file);
    let hunkHeader = '';
    if (file) {
      for (const hunk of file.hunks) {
        const hunkEnd = hunk.lineNumberStart + hunk.lines.length - 1;
        if (comment.startLine >= hunk.lineNumberStart && comment.startLine <= hunkEnd) {
          hunkHeader = hunk.header;
          break;
        }
      }
    }
    const diffLines = hunkHeader ? [hunkHeader, ...comment.diffLines] : comment.diffLines;
    const blockquote = comment.body.split('\n').map(l => `> ${l}`).join('\n');
    parts.push(`### ${comment.file}\n\n\`\`\`diff\n${diffLines.join('\n')}\n\`\`\`\n${blockquote}`);
  }
  return parts.join('\n\n---\n\n');
}

function formatFileComments(fileComments: Record<string, FileComment[]>): string {
  const parts: string[] = [];
  for (const comments of Object.values(fileComments)) {
    for (const comment of comments) {
      const range =
        comment.startLine === comment.endLine
          ? `line ${comment.startLine}`
          : `lines ${comment.startLine}–${comment.endLine}`;
      const blockquote = comment.body.split('\n').map(l => `> ${l}`).join('\n');
      parts.push(
        `### ${comment.file} (${range})\n\n\`\`\`\n${comment.contentLines.join('\n')}\n\`\`\`\n${blockquote}`
      );
    }
  }
  return parts.join('\n\n---\n\n');
}

function formatExport(
  comments: Comment[],
  files: DiffFile[],
  fileComments: Record<string, FileComment[]>
): string {
  const diffPart = formatDiffComments(comments, files);
  const filePart = formatFileComments(fileComments);
  if (diffPart && filePart) return `${diffPart}\n\n---\n\n${filePart}`;
  return diffPart || filePart;
}

export default function ExportModal({ comments, files, fileComments, base, target, info, onClose }: Props) {
  const text = formatExport(comments, files, fileComments);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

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

  function handleCopy() {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-white rounded-lg shadow-xl w-3/4 h-[88vh] flex flex-col p-4">
        <div className="flex justify-between items-center mb-3 shrink-0">
          <h2 className="text-lg font-semibold text-gray-800">Export Review</h2>
          <div className="flex items-center gap-2">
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
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-700 text-2xl leading-none"
            >
              ×
            </button>
          </div>
        </div>

        {text.length === 0 ? (
          <p className="text-gray-500 text-sm py-4 text-center">No comments to export.</p>
        ) : (
          <textarea
            className="flex-1 font-mono text-sm p-3 border border-gray-200 rounded bg-gray-50 resize-none focus:outline-none"
            readOnly
            value={text}
            onClick={e => (e.target as HTMLTextAreaElement).select()}
          />
        )}
      </div>
    </div>
  );
}
