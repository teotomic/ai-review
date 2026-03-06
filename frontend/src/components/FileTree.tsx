import { useState } from 'react';
import { FileComment } from '../types';

interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  children: TreeNode[];
}

function buildTree(filePaths: string[]): TreeNode[] {
  const root: TreeNode[] = [];
  for (const filePath of [...filePaths].sort()) {
    const parts = filePath.split('/');
    let nodes = root;
    for (let i = 0; i < parts.length; i++) {
      const isLast = i === parts.length - 1;
      const partPath = parts.slice(0, i + 1).join('/');
      let node = nodes.find(n => n.name === parts[i]);
      if (!node) {
        node = { name: parts[i], path: partPath, isDir: !isLast, children: [] };
        nodes.push(node);
      }
      nodes = node.children;
    }
  }
  return root;
}

interface NodeProps {
  node: TreeNode;
  selectedFile: string | null;
  commentCounts: Record<string, number>;
  expanded: Set<string>;
  onToggle: (path: string) => void;
  onSelectFile: (path: string) => void;
  depth: number;
}

function Node({ node, selectedFile, commentCounts, expanded, onToggle, onSelectFile, depth }: NodeProps) {
  const indent = depth * 12 + 8;

  if (!node.isDir) {
    const count = commentCounts[node.path] ?? 0;
    const isSelected = node.path === selectedFile;
    return (
      <button
        onClick={() => onSelectFile(node.path)}
        className={`w-full text-left flex items-center gap-1.5 py-0.5 pr-2 text-sm hover:bg-gray-100 transition-colors ${
          isSelected ? 'bg-blue-50 text-blue-700 font-medium' : 'text-gray-700'
        }`}
        style={{ paddingLeft: `${indent}px` }}
      >
        <span className="text-gray-300 shrink-0">▪</span>
        <span className="truncate flex-1">{node.name}</span>
        {count > 0 && (
          <span className="shrink-0 text-xs bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded-full">
            {count}
          </span>
        )}
      </button>
    );
  }

  const isOpen = expanded.has(node.path);
  return (
    <div>
      <button
        onClick={() => onToggle(node.path)}
        className="w-full text-left flex items-center gap-1.5 py-0.5 pr-2 text-sm hover:bg-gray-100 text-gray-600 font-medium transition-colors"
        style={{ paddingLeft: `${indent}px` }}
      >
        <span className="text-gray-400 text-xs w-3 shrink-0">{isOpen ? '▾' : '▸'}</span>
        <span className="truncate">{node.name}</span>
      </button>
      {isOpen && node.children.map(child => (
        <Node
          key={child.path}
          node={child}
          selectedFile={selectedFile}
          commentCounts={commentCounts}
          expanded={expanded}
          onToggle={onToggle}
          onSelectFile={onSelectFile}
          depth={depth + 1}
        />
      ))}
    </div>
  );
}

interface Props {
  filePaths: string[];
  selectedFile: string | null;
  fileComments: Record<string, FileComment[]>;
  onSelectFile: (path: string) => void;
}

export default function FileTree({ filePaths, selectedFile, fileComments, onSelectFile }: Props) {
  const tree = buildTree(filePaths);

  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(tree.filter(n => n.isDir).map(n => n.path))
  );

  function toggle(path: string) {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  const commentCounts: Record<string, number> = {};
  for (const [path, comments] of Object.entries(fileComments)) {
    if (comments.length > 0) commentCounts[path] = comments.length;
  }

  return (
    <div className="py-2">
      <div className="px-3 py-1 text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
        Files ({filePaths.length})
      </div>
      {tree.map(node => (
        <Node
          key={node.path}
          node={node}
          selectedFile={selectedFile}
          commentCounts={commentCounts}
          expanded={expanded}
          onToggle={toggle}
          onSelectFile={onSelectFile}
          depth={0}
        />
      ))}
    </div>
  );
}
