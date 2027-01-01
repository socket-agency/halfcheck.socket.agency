"use client";

import { useCallback, useEffect, useState } from "react";
import type { UIMessage } from "ai";
import { ApiError, apiFetch } from "@/lib/api-client";
import { toUIMessages, type StoredChatMessage } from "@/lib/chat-scope";

export interface ConversationSummary {
  id: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
}

const base = (agencySlug: string) => `/api/${encodeURIComponent(agencySlug)}/conversations`;

/** The viewer's chats in one agency: list, open one, forget one. */
export function useConversations(agencySlug: string) {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await apiFetch<{ conversations: ConversationSummary[] }>(base(agencySlug));
      setConversations(data.conversations);
      setError(null);
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Could not load your chats");
    } finally {
      setLoading(false);
    }
  }, [agencySlug]);

  useEffect(() => {
    let active = true;
    apiFetch<{ conversations: ConversationSummary[] }>(base(agencySlug))
      .then((data) => {
        if (!active) return;
        setConversations(data.conversations);
        setError(null);
      })
      .catch((failure: unknown) => {
        if (active) setError(failure instanceof ApiError ? failure.message : "Could not load your chats");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [agencySlug]);

  const loadMessages = useCallback(
    async (conversationId: string): Promise<UIMessage[]> => {
      const data = await apiFetch<{ messages: StoredChatMessage[] }>(
        `${base(agencySlug)}/${encodeURIComponent(conversationId)}/messages`,
      );
      return toUIMessages(data.messages);
    },
    [agencySlug],
  );

  const remove = useCallback(
    async (conversationId: string, onRemoved: () => void) => {
      await apiFetch(`${base(agencySlug)}/${encodeURIComponent(conversationId)}`, { method: "DELETE" });
      setConversations((current) => current.filter((conversation) => conversation.id !== conversationId));
      onRemoved();
    },
    [agencySlug],
  );

  return { conversations, loading, error, refresh, loadMessages, remove };
}
