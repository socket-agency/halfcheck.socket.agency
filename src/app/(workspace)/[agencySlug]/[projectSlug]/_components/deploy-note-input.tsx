"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { DEPLOY_NOTE_MAX_LENGTH } from "@/lib/schemas/task";

interface DeployNoteInputProps {
  id: string;
  note: string | null;
  onSave: (note: string | null) => Promise<boolean>;
}

export function DeployNoteInput({ id, note, onSave }: DeployNoteInputProps) {
  const [draft, setDraft] = useState<string | null>(null);

  async function saveDraft() {
    if (draft === null) return;
    const typed = draft.trim() || null;
    if (typed === note || (await onSave(typed))) {
      setDraft((current) => (current === draft ? null : current));
    }
  }

  return (
    <Input
      id={id}
      value={draft ?? note ?? ""}
      maxLength={DEPLOY_NOTE_MAX_LENGTH}
      autoComplete="off"
      placeholder="For example: no access to the server"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => void saveDraft()}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape" && draft !== null) {
          event.stopPropagation();
          setDraft(null);
        }
      }}
    />
  );
}
