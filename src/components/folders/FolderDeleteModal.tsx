import React, { useState } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import type { FolderRecord } from '@/types/domain';
import {
  deleteFolderWithStrategy,
  type FolderDeleteStrategy,
} from '@/database/repository';
import { getDescendantFolderIds } from '@/features/folder-management/folderUtils';

interface FolderDeleteModalProps {
  folder: FolderRecord;
  allFolders: FolderRecord[];
  directLinkCount: number;
  recursiveLinkCount: number;
  onClose: () => void;
  onDeleted: (folderId: string) => void;
}

export const FolderDeleteModal: React.FC<FolderDeleteModalProps> = ({
  folder,
  allFolders,
  directLinkCount,
  recursiveLinkCount,
  onClose,
  onDeleted,
}) => {
  const [strategy, setStrategy] = useState<FolderDeleteStrategy>('move_to_parent');
  const [targetFolderId, setTargetFolderId] = useState<string>('');
  const [isDeleting, setIsDeleting] = useState(false);

  const descendants = new Set(getDescendantFolderIds(allFolders, folder.id));
  const validTargets = allFolders.filter((f) => !descendants.has(f.id));
  const parentName = folder.parent_id
    ? allFolders.find((f) => f.id === folder.parent_id)?.name ?? 'Parent Folder'
    : 'Unfiled (Root)';

  const handleConfirm = async () => {
    setIsDeleting(true);
    try {
      await deleteFolderWithStrategy(
        folder.id,
        strategy,
        strategy === 'move_to_folder' ? targetFolderId || null : null
      );
      onDeleted(folder.id);
      onClose();
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-folder-title"
        className="w-full max-w-md rounded-xl border bg-card p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h2 id="delete-folder-title" className="text-base font-semibold">
                Delete "{folder.name}"
              </h2>
              <p className="text-xs text-muted-foreground">
                {directLinkCount} direct link(s) · {recursiveLinkCount} total including subfolders
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-muted-foreground hover:bg-muted"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-2.5">
          <p className="text-xs font-medium text-muted-foreground">
            Choose what should happen to the links and subfolders inside "{folder.name}":
          </p>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 hover:bg-muted/50">
            <input
              type="radio"
              name="delete-strategy"
              value="move_to_parent"
              checked={strategy === 'move_to_parent'}
              onChange={() => setStrategy('move_to_parent')}
              className="mt-0.5"
            />
            <div className="text-xs">
              <div className="font-medium text-foreground">
                Move contents to {parentName}
              </div>
              <div className="text-muted-foreground">
                Preserves all links and subfolders by moving them up one level.
              </div>
            </div>
          </label>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 hover:bg-muted/50">
            <input
              type="radio"
              name="delete-strategy"
              value="move_to_folder"
              checked={strategy === 'move_to_folder'}
              onChange={() => setStrategy('move_to_folder')}
              className="mt-0.5"
            />
            <div className="w-full text-xs">
              <div className="font-medium text-foreground">
                Move contents to another folder
              </div>
              <div className="text-muted-foreground">
                Select a destination folder below.
              </div>
              {strategy === 'move_to_folder' && (
                <select
                  value={targetFolderId}
                  onChange={(e) => setTargetFolderId(e.target.value)}
                  className="mt-2 w-full rounded-md border bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="">Unfiled (Root)</option>
                  {validTargets.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </label>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-destructive/30 p-3 hover:bg-destructive/5">
            <input
              type="radio"
              name="delete-strategy"
              value="delete_all"
              checked={strategy === 'delete_all'}
              onChange={() => setStrategy('delete_all')}
              className="mt-0.5"
            />
            <div className="text-xs">
              <div className="font-medium text-destructive">
                Delete folder, subfolders, and move links to Trash
              </div>
              <div className="text-muted-foreground">
                Links can still be recovered from Trash later.
              </div>
            </div>
          </label>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isDeleting}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-destructive px-3 py-1.5 text-xs font-semibold text-destructive-foreground hover:opacity-90 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {isDeleting ? 'Deleting…' : 'Confirm Delete'}
          </button>
        </div>
      </div>
    </div>
  );
};
