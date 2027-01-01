"use client";

import { useRef } from "react";
import { Check, Ellipsis, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const ITEM_CLASSES = "pointer-coarse:h-11";

export function FeatureMenu({
  id,
  name,
  busy,
  onRename,
  onFinish,
  onRemove,
}: {
  id: string;
  name: string;
  busy: boolean;
  onRename: () => void;
  onFinish: () => void;
  onRemove: () => void;
}) {
  const opensForm = useRef(false);

  function openForm(open: () => void) {
    opensForm.current = true;
    open();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            id={id}
            variant="ghost"
            size="icon"
            aria-label={`Manage ${name}`}
            className="text-muted-foreground pointer-coarse:size-11"
          />
        }
      >
        <Ellipsis aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent data-menu-of={id} className="w-44" finalFocus={() => !opensForm.current}>
        <DropdownMenuItem disabled={busy} className={ITEM_CLASSES} onClick={() => openForm(onRename)}>
          <Pencil aria-hidden />
          Rename
        </DropdownMenuItem>
        <DropdownMenuItem disabled={busy} className={ITEM_CLASSES} onClick={onFinish}>
          <Check aria-hidden />
          Mark finished
        </DropdownMenuItem>
        <DropdownMenuItem disabled={busy} variant="destructive" className={ITEM_CLASSES} onClick={() => openForm(onRemove)}>
          <Trash2 aria-hidden />
          Remove
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
