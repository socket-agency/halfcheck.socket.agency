"use client";

import { useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { DIMMED_WHILE_BUSY } from "@/components/confirm-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

export interface UnfinishedName {
  askToFinish: () => void;
}

const BUTTON_CLASSES = cn("pointer-coarse:h-11", DIMMED_WHILE_BUSY);

export function FeatureNameField({
  ref,
  initialName = "",
  submitLabel,
  onSubmit,
  onCancel,
  className,
}: {
  ref?: Ref<UnfinishedName>;
  initialName?: string;
  submitLabel: string;
  onSubmit: (name: string) => Promise<unknown>;
  onCancel: () => void;
  className?: string;
}) {
  const id = useId();
  const field = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initialName);
  const [refusal, setRefusal] = useState<{ message: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    field.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, []);

  useEffect(() => {
    if (refusal) input.current?.focus();
  }, [refusal]);

  useImperativeHandle(ref, () => ({
    askToFinish: () => setRefusal({ message: saving ? "The feature is still being added" : "Add the feature or cancel it first" }),
  }));

  async function submit() {
    if (saving) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setRefusal({ message: "The feature needs a name" });
      return;
    }
    setSaving(true);
    setRefusal(null);
    try {
      await onSubmit(trimmed);
    } catch (failure) {
      const message = failure instanceof ApiError ? failure.message : "Could not save the feature";
      const fieldIsGone = input.current === null;
      if (fieldIsGone) {
        toast.error(message, { description: `"${trimmed}" was not saved.` });
        return;
      }
      setRefusal({ message });
      setSaving(false);
    }
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      event.stopPropagation();
      if (!saving) onCancel();
    }
    if (event.key === "Enter" && event.target === input.current) {
      event.preventDefault();
      void submit();
    }
  }

  return (
    <div ref={field} data-own-enter onKeyDown={handleKeyDown} className={cn("space-y-1.5", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`${id}-name`} className="sr-only">
          Feature name
        </label>
        <Input
          ref={input}
          id={`${id}-name`}
          name="feature-name"
          autoFocus
          autoComplete="off"
          enterKeyHint="done"
          required
          maxLength={60}
          readOnly={saving}
          placeholder="Feature name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={refusal && !saving ? true : undefined}
          aria-describedby={refusal ? `${id}-refusal` : undefined}
          className="w-64 max-w-full max-sm:w-44 pointer-coarse:h-11"
        />
        <Button type="button" variant="secondary" focusableWhenDisabled disabled={saving} onClick={() => void submit()} className={BUTTON_CLASSES}>
          {saving ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : null}
          {submitLabel}
        </Button>
        <Button type="button" variant="ghost" focusableWhenDisabled disabled={saving} onClick={onCancel} className={BUTTON_CLASSES}>
          Cancel
        </Button>
      </div>
      {refusal ? (
        <p id={`${id}-refusal`} role="alert" className="text-xs text-primary">
          {refusal.message}
        </p>
      ) : null}
    </div>
  );
}
