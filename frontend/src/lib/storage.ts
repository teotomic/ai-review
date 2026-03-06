import { Comment, FileComment } from '../types';

interface ReviewData {
  comments: Comment[];
}

function getKey(base: string, target: string): string {
  return `ai-review:${base}:${target}`;
}

export function loadComments(base: string, target: string): Comment[] {
  try {
    const raw = localStorage.getItem(getKey(base, target));
    if (!raw) return [];
    const data: ReviewData = JSON.parse(raw);
    return data.comments ?? [];
  } catch {
    return [];
  }
}

export function saveComments(base: string, target: string, comments: Comment[]): void {
  const data: ReviewData = { comments };
  localStorage.setItem(getKey(base, target), JSON.stringify(data));
}

// File explorer comments — keyed by headHash, stored as { [filePath]: FileComment[] }
export function loadFileComments(headHash: string): Record<string, FileComment[]> {
  try {
    const raw = localStorage.getItem(`ai-review-explorer:${headHash}`);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export function saveFileComments(headHash: string, byFile: Record<string, FileComment[]>): void {
  localStorage.setItem(`ai-review-explorer:${headHash}`, JSON.stringify(byFile));
}
