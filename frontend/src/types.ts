export interface Comment {
  id: string;
  file: string;
  startLine: number;
  endLine: number;
  diffLines: string[];
  body: string;
}

export type DiffLineType = 'context' | 'add' | 'remove';

export interface DiffLine {
  type: DiffLineType;
  content: string;
  lineNumber: number; // 1-indexed, sequential across all hunks in the file
}

export interface DiffHunk {
  header: string;
  lineNumberStart: number; // lineNumber of the first content line
  lines: DiffLine[];
}

export interface DiffFile {
  oldPath: string;
  newPath: string;
  hunks: DiffHunk[];
  additions: number;
  deletions: number;
}

export interface FileComment {
  id: string;
  file: string;
  startLine: number;
  endLine: number;
  contentLines: string[];
  body: string;
}

export interface CommitInfo {
  hash: string;
  shortHash: string;
  message: string;
  date: string;
}

export interface ReviewInfo {
  branch: string;
  headHash: string;
  headMessage: string;
  repoPath: string;
}
