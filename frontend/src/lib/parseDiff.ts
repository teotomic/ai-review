import { DiffFile, DiffHunk, DiffLine } from '../types';

export function parseDiff(raw: string): DiffFile[] {
  const files: DiffFile[] = [];
  if (!raw.trim()) return files;

  const lines = raw.split('\n');
  let i = 0;

  while (i < lines.length) {
    if (!lines[i].startsWith('diff --git ')) {
      i++;
      continue;
    }

    const file: DiffFile = {
      oldPath: '',
      newPath: '',
      hunks: [],
      additions: 0,
      deletions: 0,
    };
    i++; // skip 'diff --git' line

    // Parse file header (index line, --- , +++)
    while (i < lines.length && !lines[i].startsWith('@@') && !lines[i].startsWith('diff --git ')) {
      if (lines[i].startsWith('--- ')) {
        const p = lines[i].slice(4);
        file.oldPath = p === '/dev/null' ? '' : p.replace(/^a\//, '');
      } else if (lines[i].startsWith('+++ ')) {
        const p = lines[i].slice(4);
        file.newPath = p === '/dev/null' ? '' : p.replace(/^b\//, '');
      }
      i++;
    }

    let lineNum = 0;

    // Parse hunks
    while (i < lines.length && !lines[i].startsWith('diff --git ')) {
      if (lines[i].startsWith('@@')) {
        const hunkHeader = lines[i];
        i++;
        const hunkLines: DiffLine[] = [];
        const hunkStart = lineNum + 1;

        while (
          i < lines.length &&
          !lines[i].startsWith('@@') &&
          !lines[i].startsWith('diff --git ')
        ) {
          lineNum++;
          const content = lines[i];
          let type: DiffLine['type'];
          if (content.startsWith('+')) {
            type = 'add';
            file.additions++;
          } else if (content.startsWith('-')) {
            type = 'remove';
            file.deletions++;
          } else {
            type = 'context';
          }
          hunkLines.push({ type, content, lineNumber: lineNum });
          i++;
        }

        const hunk: DiffHunk = {
          header: hunkHeader,
          lineNumberStart: hunkStart,
          lines: hunkLines,
        };
        file.hunks.push(hunk);
      } else {
        i++;
      }
    }

    files.push(file);
  }

  return files;
}
