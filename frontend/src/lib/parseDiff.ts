import { DiffFile, DiffHighlights, DiffHunk, DiffLine } from '../types';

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

/**
 * Extract new-file line numbers for added/removed lines from a DiffFile.
 * Parses hunk headers like "@@ -10,5 +12,8 @@" to get actual new-file line numbers.
 */
export function extractDiffHighlights(file: DiffFile): DiffHighlights {
  const addedLines = new Set<number>();
  const removedAfter = new Map<number, string[]>();

  for (const hunk of file.hunks) {
    // Parse hunk header: @@ -oldStart[,oldCount] +newStart[,newCount] @@
    const match = hunk.header.match(/@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (!match) continue;

    let newLine = parseInt(match[2], 10);
    let pendingRemoved: string[] = [];

    for (const line of hunk.lines) {
      if (line.type === 'remove') {
        // Collect removed lines — they'll be attached after the next context/add line
        pendingRemoved.push(line.content.slice(1)); // strip leading '-'
      } else if (line.type === 'add') {
        addedLines.add(newLine);
        if (pendingRemoved.length > 0) {
          // Attach removed lines before this added line
          const existing = removedAfter.get(newLine - 1) ?? [];
          removedAfter.set(newLine - 1, [...existing, ...pendingRemoved]);
          pendingRemoved = [];
        }
        newLine++;
      } else {
        // context line
        if (pendingRemoved.length > 0) {
          const existing = removedAfter.get(newLine - 1) ?? [];
          removedAfter.set(newLine - 1, [...existing, ...pendingRemoved]);
          pendingRemoved = [];
        }
        newLine++;
      }
    }

    // Flush any remaining removed lines at end of hunk
    if (pendingRemoved.length > 0) {
      const existing = removedAfter.get(newLine - 1) ?? [];
      removedAfter.set(newLine - 1, [...existing, ...pendingRemoved]);
    }
  }

  return { addedLines, removedAfter };
}
