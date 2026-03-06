import { Comment } from '../types';

interface ReviewData {
  comments: Comment[];
}

function getKey(headHash: string): string {
  return `ai-review:${headHash}`;
}

export function loadComments(headHash: string): Comment[] {
  try {
    const raw = localStorage.getItem(getKey(headHash));
    if (!raw) return [];
    const data: ReviewData = JSON.parse(raw);
    return data.comments ?? [];
  } catch {
    return [];
  }
}

export function saveComments(headHash: string, comments: Comment[]): void {
  const data: ReviewData = { comments };
  localStorage.setItem(getKey(headHash), JSON.stringify(data));
}
