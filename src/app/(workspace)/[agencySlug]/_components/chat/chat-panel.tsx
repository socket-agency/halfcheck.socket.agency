"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { History, Loader2, Plus, SendHorizontal, Sparkles, Square, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmRow } from "@/components/confirm-row";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Markdown } from "@/components/ui/markdown";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useConversations } from "@/hooks/use-conversations";
import { useFocusNext } from "@/hooks/use-focus-next";
import { ApiError } from "@/lib/api-client";
import { TASKS_CHANGED_EVENT, turnChangedTasks } from "@/lib/chat-changes";
import { projectSlugFromPath } from "@/lib/chat-scope";
import { formatRelativeTime } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { useWorkspace } from "../workspace-provider";

interface OpenChat {
  id: string;
  messages: UIMessage[];
}

const MESSAGE_INPUT_ID = "assistant-input";
const DELETE_BUTTON_ID = "assistant-delete-chat";

const newChat = (): OpenChat => ({ id: crypto.randomUUID(), messages: [] });

/** The assistant, as a sheet on the right. It knows the agency and, inside a project, that project. */
export function ChatPanel({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { agency, projects } = useWorkspace();
  const pathname = usePathname();
  const projectSlug = useMemo(
    () => projectSlugFromPath(pathname, agency.slug, projects.map((project) => project.slug)),
    [pathname, agency.slug, projects],
  );
  const project = projects.find((candidate) => candidate.slug === projectSlug);
  const history = useConversations(agency.slug);
  const [chat, setChat] = useState<OpenChat>(newChat);
  const [opening, setOpening] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const focusNext = useFocusNext();

  async function openConversation(id: string) {
    setOpening(true);
    try {
      setChat({ id, messages: await history.loadMessages(id) });
      setConfirmDelete(false);
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Could not open that chat");
    } finally {
      setOpening(false);
    }
  }

  function startNewChat() {
    setChat(newChat());
    setConfirmDelete(false);
  }

  async function deleteCurrent() {
    if (deleting) return;
    setDeleting(true);
    try {
      await history.remove(chat.id, () => {
        startNewChat();
        focusNext(MESSAGE_INPUT_ID);
      });
      toast.success("Chat deleted");
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : "Could not delete the chat");
    } finally {
      setDeleting(false);
    }
  }

  const saved = history.conversations.some((conversation) => conversation.id === chat.id);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md max-sm:data-[side=right]:border-l-0" showCloseButton>
        <SheetTitle className="sr-only">Assistant</SheetTitle>
        <SheetDescription className="sr-only">
          Ask about tasks and projects in {agency.name}
          {project ? `, focused on ${project.name}` : ""}.
        </SheetDescription>

        <div className="flex items-center gap-2 border-b border-border px-4 py-3 pr-12">
          <Sparkles aria-hidden className="size-4 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">Assistant</p>
            <p className="truncate text-xs text-muted-foreground">{project ? project.name : agency.name}</p>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Previous chats" />}>
              <History />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Previous chats</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {history.loading ? (
                  <DropdownMenuItem disabled>Loading…</DropdownMenuItem>
                ) : history.error ? (
                  <DropdownMenuItem onClick={() => void history.refresh()}>{history.error} Try again</DropdownMenuItem>
                ) : history.conversations.length === 0 ? (
                  <DropdownMenuItem disabled>Nothing yet</DropdownMenuItem>
                ) : (
                  history.conversations.map((conversation) => (
                    <DropdownMenuItem key={conversation.id} onClick={() => void openConversation(conversation.id)}>
                      <span className="min-w-0 flex-1 truncate">{conversation.title ?? "Untitled chat"}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{formatRelativeTime(conversation.updatedAt)}</span>
                    </DropdownMenuItem>
                  ))
                )}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="ghost" size="icon-sm" aria-label="New chat" onClick={startNewChat}>
            <Plus />
          </Button>
        </div>

        {opening ? (
          <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground" role="status">
            <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
            Opening chat…
          </div>
        ) : (
          <Conversation
            key={chat.id}
            chat={chat}
            agencySlug={agency.slug}
            projectSlug={projectSlug}
            projectName={project?.name}
            onFinished={(messages) => {
              // The sheet unmounts when closed; keeping the transcript here lets it reopen where it was.
              setChat((current) => (current.id === chat.id ? { ...current, messages } : current));
              void history.refresh();
              if (turnChangedTasks(messages)) window.dispatchEvent(new Event(TASKS_CHANGED_EVENT));
            }}
            footer={
              saved ? (
                confirmDelete ? (
                  <ConfirmRow
                    question="Delete this chat?"
                    confirmLabel="Delete"
                    size="xs"
                    busy={deleting}
                    onConfirm={() => void deleteCurrent()}
                    onKeep={() => {
                      setConfirmDelete(false);
                      focusNext(DELETE_BUTTON_ID);
                    }}
                  />
                ) : (
                  <Button id={DELETE_BUTTON_ID} size="xs" variant="ghost" className="text-muted-foreground" onClick={() => setConfirmDelete(true)}>
                    <Trash2 aria-hidden data-icon="inline-start" />
                    Delete chat
                  </Button>
                )
              ) : null
            }
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function toolLabel(part: { type: string; toolName?: string; state?: string }): string {
  const name = part.toolName ?? part.type.replace(/^tool-/, "");
  const readable = name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  if (part.state === "output-error") return `Could not ${readable}`;
  if (part.state === "output-available") return `Checked ${readable}`;
  return `Checking ${readable}…`;
}

function Conversation({
  chat,
  agencySlug,
  projectSlug,
  projectName,
  onFinished,
  footer,
}: {
  chat: OpenChat;
  agencySlug: string;
  projectSlug: string | undefined;
  projectName: string | undefined;
  onFinished: (messages: UIMessage[]) => void;
  footer: React.ReactNode;
}) {
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        // The server owns the history: only the newest message travels, with where it was asked.
        prepareSendMessagesRequest({ messages, id }) {
          return { body: { id, message: messages[messages.length - 1], agencySlug, projectSlug } };
        },
      }),
    [agencySlug, projectSlug],
  );
  const { messages, sendMessage, status, error, clearError, regenerate, stop } = useChat({
    id: chat.id,
    messages: chat.messages,
    transport,
    onFinish: ({ messages: finished }) => onFinished(finished),
  });
  const [input, setInput] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);

  function submit() {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    void sendMessage({ text });
  }

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.length === 0 ? (
          <div className="mx-auto max-w-xs py-10 text-center">
            <p className="text-sm font-medium">What would you like to know?</p>
            <p className="mt-2 text-sm text-muted-foreground">
              {projectName
                ? `Ask about ${projectName}: what is overdue, what changed this week, or tell me to create or update tasks.`
                : "Ask across the whole agency: which projects are behind, what is overdue, or what someone is working on."}
            </p>
          </div>
        ) : (
          <ol className="space-y-3">
            {messages.map((message) => {
              const mine = message.role === "user";
              return (
                <li key={message.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                  <div
                    className={cn(
                      "max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm",
                      mine ? "bg-primary/15 text-foreground" : "bg-card text-foreground",
                    )}
                  >
                    {message.parts.map((part, index) => {
                      if (part.type === "text") return <Markdown key={index}>{part.text}</Markdown>;
                      if (part.type.startsWith("tool-") || part.type === "dynamic-tool") {
                        return (
                          <span key={index} className="my-1 block rounded bg-accent px-2 py-1 font-mono text-[11px] text-muted-foreground">
                            {toolLabel(part as { type: string; toolName?: string; state?: string })}
                          </span>
                        );
                      }
                      return null;
                    })}
                  </div>
                </li>
              );
            })}
            {status === "submitted" ? (
              <li className="flex justify-start" aria-label="Thinking">
                <span className="flex items-center gap-1 rounded-xl bg-card px-3.5 py-3">
                  <span className="size-1.5 animate-pulse rounded-full bg-primary" />
                  <span className="size-1.5 animate-pulse rounded-full bg-primary [animation-delay:150ms]" />
                  <span className="size-1.5 animate-pulse rounded-full bg-primary [animation-delay:300ms]" />
                </span>
              </li>
            ) : null}
          </ol>
        )}
        {error ? (
          <div role="alert" className="mt-3 space-y-2 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-3 text-sm">
            <p>{error.message || "The assistant could not answer."}</p>
            <div className="flex gap-2">
              <Button size="xs" variant="outline" onClick={() => void regenerate()}>
                Retry
              </Button>
              <Button size="xs" variant="ghost" onClick={clearError}>
                Dismiss
              </Button>
            </div>
          </div>
        ) : null}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="border-t border-border p-3"
      >
        <label htmlFor={MESSAGE_INPUT_ID} className="sr-only">
          Message
        </label>
        <div className="flex items-end gap-2">
          <Textarea
            id={MESSAGE_INPUT_ID}
            rows={1}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit();
              }
            }}
            placeholder={projectName ? `Ask about ${projectName}` : "Ask about your projects"}
            className="max-h-40 min-h-9 flex-1 resize-none"
          />
          {busy ? (
            <Button type="button" size="icon" variant="outline" aria-label="Stop" onClick={stop}>
              <Square />
            </Button>
          ) : (
            <Button type="submit" size="icon" aria-label="Send" disabled={!input.trim()} className="hover:bg-primary/90">
              <SendHorizontal />
            </Button>
          )}
        </div>
        {footer ? <div className="mt-2">{footer}</div> : null}
      </form>
    </>
  );
}
