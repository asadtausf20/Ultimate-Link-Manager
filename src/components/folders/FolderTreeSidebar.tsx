import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Edit2,
  Folder,
  FolderOpen,
  FolderPlus,
  MoreHorizontal,
  Plus,
  Trash2,
} from 'lucide-react';
import type { FolderRecord } from '@/types/domain';
import type { FolderTreeNode } from '@/features/folder-management/folderUtils';
import {
  bulkUpdateLinks,
  createFolder,
  moveFolder,
  renameFolder,
} from '@/database/repository';
import { FolderDeleteModal } from './FolderDeleteModal';
import { cn } from '@/utils/cn';

interface FolderTreeSidebarProps {
  userId: string;
  tree: FolderTreeNode[];
  allFolders: FolderRecord[];
  selectedFolderId: string | null;
  onSelectFolder: (folderId: string) => void;
  onNotify?: (msg: string) => void;
}

export const FolderTreeSidebar: React.FC<FolderTreeSidebarProps> = ({
  userId,
  tree,
  allFolders,
  selectedFolderId,
  onSelectFolder,
  onNotify,
}) => {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [creatingParentId, setCreatingParentId] = useState<string | null | undefined>(
    undefined
  );
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deletingNode, setDeletingNode] = useState<FolderTreeNode | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    const parentId = creatingParentId === undefined ? null : creatingParentId;
    const created = await createFolder(userId, trimmed, parentId);
    if (parentId) {
      setExpanded((prev) => new Set(prev).add(parentId));
    }
    setNewFolderName('');
    setCreatingParentId(undefined);
    onSelectFolder(created.id);
    onNotify?.(`Created folder "${created.name}"`);
  };

  const handleRenameSubmit = async (id: string) => {
    const trimmed = renameValue.trim();
    setRenamingId(null);
    if (!trimmed) return;
    await renameFolder(id, trimmed);
    onNotify?.(`Renamed folder to "${trimmed}"`);
  };

  const handleDropOnFolder = async (e: React.DragEvent, targetFolderId: string | null) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverId(null);

    const draggedFolderId = e.dataTransfer.getData('application/x-ulm-folder-id');
    const draggedLinkIdsRaw = e.dataTransfer.getData('application/x-ulm-link-ids');

    if (draggedFolderId) {
      if (draggedFolderId === targetFolderId) return;
      const res = await moveFolder(draggedFolderId, targetFolderId);
      if (!res.ok) {
        onNotify?.(res.error ?? 'Could not move folder');
      } else {
        if (targetFolderId) {
          setExpanded((prev) => new Set(prev).add(targetFolderId));
        }
        onNotify?.('Moved folder');
      }
      return;
    }

    if (draggedLinkIdsRaw) {
      try {
        const ids = JSON.parse(draggedLinkIdsRaw) as string[];
        if (ids.length > 0) {
          await bulkUpdateLinks(ids, { folder_id: targetFolderId });
          onNotify?.(`Moved ${ids.length} link(s)`);
        }
      } catch {
        // Ignore malformed drop payload
      }
    }
  };

  const renderNode = (node: FolderTreeNode) => {
    const isExpanded = expanded.has(node.folder.id);
    const isSelected = selectedFolderId === node.folder.id;
    const hasChildren = node.children.length > 0;
    const isRenaming = renamingId === node.folder.id;
    const isDragOver = dragOverId === node.folder.id;

    return (
      <div key={node.folder.id}>
        <div
          draggable={!isRenaming}
          onDragStart={(e) => {
            e.dataTransfer.setData('application/x-ulm-folder-id', node.folder.id);
            e.dataTransfer.effectAllowed = 'move';
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOverId(node.folder.id);
          }}
          onDragLeave={() => {
            if (dragOverId === node.folder.id) setDragOverId(null);
          }}
          onDrop={(e) => void handleDropOnFolder(e, node.folder.id)}
          style={{ paddingLeft: `${node.depth * 14 + 6}px` }}
          className={cn(
            'group relative flex items-center gap-1 rounded-md py-1 pr-1.5 text-xs transition select-none',
            isSelected
              ? 'bg-primary/10 font-medium text-primary'
              : 'text-foreground/85 hover:bg-muted',
            isDragOver && 'ring-2 ring-primary bg-primary/15'
          )}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleExpand(node.folder.id);
            }}
            className={cn(
              'flex h-4 w-4 shrink-0 items-center justify-center rounded hover:bg-muted-foreground/15',
              !hasChildren && 'invisible'
            )}
            aria-label={isExpanded ? 'Collapse folder' : 'Expand folder'}
          >
            {isExpanded ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectFolder(node.folder.id)}
            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
          >
            {isExpanded ? (
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            ) : (
              <Folder className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            )}

            {isRenaming ? (
              <input
                autoFocus
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onBlur={() => void handleRenameSubmit(node.folder.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleRenameSubmit(node.folder.id);
                  if (e.key === 'Escape') setRenamingId(null);
                }}
                onClick={(e) => e.stopPropagation()}
                className="w-full rounded border bg-background px-1 py-0.5 text-xs"
              />
            ) : (
              <span className="truncate">{node.folder.name}</span>
            )}
          </button>

          <span className="ml-1 shrink-0 text-[10px] text-muted-foreground">
            {node.recursiveCount}
          </span>

          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpenId(menuOpenId === node.folder.id ? null : node.folder.id);
              }}
              className="rounded p-0.5 opacity-0 hover:bg-muted-foreground/20 group-hover:opacity-100 focus:opacity-100"
              aria-label={`Folder actions for ${node.folder.name}`}
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>

            {menuOpenId === node.folder.id && (
              <div
                onMouseLeave={() => setMenuOpenId(null)}
                className="absolute right-0 top-6 z-30 w-40 rounded-lg border bg-card p-1 shadow-lg"
              >
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpenId(null);
                    setCreatingParentId(node.folder.id);
                    setNewFolderName('');
                    setExpanded((prev) => new Set(prev).add(node.folder.id));
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-muted"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  New Subfolder
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpenId(null);
                    setRenamingId(node.folder.id);
                    setRenameValue(node.folder.name);
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-muted"
                >
                  <Edit2 className="h-3.5 w-3.5" />
                  Rename
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpenId(null);
                    setDeletingNode(node);
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete…
                </button>
              </div>
            )}
          </div>
        </div>

        {creatingParentId === node.folder.id && (
          <form
            onSubmit={handleCreateSubmit}
            style={{ paddingLeft: `${(node.depth + 1) * 14 + 18}px` }}
            className="my-1 pr-2"
          >
            <input
              autoFocus
              placeholder="Subfolder name…"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setCreatingParentId(undefined);
              }}
              className="w-full rounded border bg-background px-2 py-1 text-xs outline-none focus:ring-1 focus:ring-primary"
            />
          </form>
        )}

        {isExpanded && node.children.map((child) => renderNode(child))}
      </div>
    );
  };

  return (
    <div className="space-y-1">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOverId('__root__');
        }}
        onDragLeave={() => {
          if (dragOverId === '__root__') setDragOverId(null);
        }}
        onDrop={(e) => void handleDropOnFolder(e, null)}
        className={cn(
          'flex items-center justify-between px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground rounded',
          dragOverId === '__root__' && 'bg-primary/10 text-primary'
        )}
      >
        <span>My Folders</span>
        <button
          type="button"
          onClick={() => {
            setCreatingParentId(null);
            setNewFolderName('');
          }}
          className="rounded p-0.5 hover:bg-muted hover:text-foreground"
          title="New root folder"
          aria-label="New root folder"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      {creatingParentId === null && (
        <form onSubmit={handleCreateSubmit} className="px-2 py-1">
          <input
            autoFocus
            placeholder="Folder name…"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setCreatingParentId(undefined);
            }}
            className="w-full rounded border bg-background px-2 py-1 text-xs outline-none focus:ring-1 focus:ring-primary"
          />
        </form>
      )}

      {tree.length === 0 && creatingParentId === undefined ? (
        <p className="px-2 py-1.5 text-xs text-muted-foreground">
          No folders yet. Click + to create one.
        </p>
      ) : (
        <div className="space-y-0.5">{tree.map(renderNode)}</div>
      )}

      {deletingNode && (
        <FolderDeleteModal
          folder={deletingNode.folder}
          allFolders={allFolders}
          directLinkCount={deletingNode.directCount}
          recursiveLinkCount={deletingNode.recursiveCount}
          onClose={() => setDeletingNode(null)}
          onDeleted={(fid) => {
            onNotify?.('Folder deleted safely');
            if (selectedFolderId === fid) {
              onSelectFolder('');
            }
          }}
        />
      )}
    </div>
  );
};
