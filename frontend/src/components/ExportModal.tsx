import { Comment, DiffFile } from '../types';

interface Props {
  comments: Comment[];
  files: DiffFile[];
  onClose: () => void;
}

function formatExport(comments: Comment[], files: DiffFile[]): string {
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

export default function ExportModal({ comments, files, onClose }: Props) {
  const text = formatExport(comments, files);

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-white rounded-lg shadow-xl w-2/3 max-h-[80vh] flex flex-col p-4">
        <div className="flex justify-between items-center mb-3 shrink-0">
          <h2 className="text-lg font-semibold text-gray-800">Export Review</h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-700 text-2xl leading-none"
          >
            ×
          </button>
        </div>

        {comments.length === 0 ? (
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
