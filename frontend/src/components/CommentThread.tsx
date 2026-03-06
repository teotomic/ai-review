import { useState } from 'react';
import { Comment } from '../types';

interface Props {
  comment: Comment;
  onEdit: (body: string) => void;
  onDelete: () => void;
}

export default function CommentThread({ comment, onEdit, onDelete }: Props) {
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(comment.body);

  function handleSave() {
    if (!body.trim()) return;
    onEdit(body.trim());
    setEditing(false);
  }

  function handleCancel() {
    setBody(comment.body);
    setEditing(false);
  }

  return (
    <div className="mx-4 my-1 border border-gray-200 rounded bg-white shadow-sm">
      <div className="p-3">
        {editing ? (
          <>
            <textarea
              autoFocus
              className="w-full p-2 border border-gray-300 rounded text-sm resize-none focus:outline-none focus:ring-1 focus:ring-blue-400"
              rows={3}
              value={body}
              onChange={e => setBody(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleSave();
                if (e.key === 'Escape') handleCancel();
              }}
            />
            <div className="flex gap-2 mt-2">
              <button
                onClick={handleSave}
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
          </>
        ) : (
          <>
            <p className="text-sm text-gray-800 whitespace-pre-wrap">{comment.body}</p>
            <div className="flex gap-3 mt-2">
              <button
                onClick={() => setEditing(true)}
                className="text-xs text-blue-600 hover:underline"
              >
                Edit
              </button>
              <button
                onClick={onDelete}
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
}
