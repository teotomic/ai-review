import { DiffFile, Comment } from '../types';

function getFileName(file: DiffFile): string {
  return file.newPath || file.oldPath;
}

interface Props {
  files: DiffFile[];
  selectedFile: string | null;
  comments: Comment[];
  onSelect: (file: string) => void;
}

export default function FileList({ files, selectedFile, comments, onSelect }: Props) {
  return (
    <div className="py-2">
      <div className="px-3 py-1 text-xs font-semibold text-gray-500 uppercase tracking-wide">
        Changed Files ({files.length})
      </div>
      {files.map(file => {
        const name = getFileName(file);
        const isSelected = name === selectedFile;
        const commentCount = comments.filter(c => c.file === name).length;
        const shortName = name.split('/').pop() ?? name;
        const dir = name.includes('/') ? name.split('/').slice(0, -1).join('/') : '';

        return (
          <button
            key={name}
            onClick={() => onSelect(name)}
            className={`w-full text-left px-3 py-2 hover:bg-gray-100 transition-colors ${
              isSelected ? 'bg-blue-50 border-l-2 border-blue-500' : 'border-l-2 border-transparent'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span
                className={`text-sm font-medium truncate ${
                  isSelected ? 'text-blue-700' : 'text-gray-800'
                }`}
              >
                {shortName}
              </span>
              {commentCount > 0 && (
                <span className="shrink-0 text-xs bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded-full">
                  {commentCount}
                </span>
              )}
            </div>
            {dir && (
              <div className="text-xs text-gray-400 truncate">{dir}</div>
            )}
            <div className="text-xs mt-0.5">
              <span className="text-green-600">+{file.additions}</span>
              {' '}
              <span className="text-red-600">-{file.deletions}</span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
