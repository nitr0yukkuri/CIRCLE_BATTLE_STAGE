"use client";

import { useCallback,useRef,useState } from "react";
import type { Dispatch,FormEvent,RefObject,SetStateAction } from "react";
import type { useProposalMutations } from "@/hooks/use-proposal-mutations";

export function useReplyComposer() {
  const [focusReply, setFocusReply] = useState(false);
  const [reply, setReply] = useState("");
  const [replyingTo, setReplyingTo] = useState("");
  const [replyMention, setReplyMention] = useState("");
  const replyInputRef = useRef<HTMLTextAreaElement>(null);

  const focusReplyInput = useCallback((input: HTMLTextAreaElement | null) => {
    replyInputRef.current = input;
    if (input && focusReply) {
      input.focus();
      setFocusReply(false);
    }
  }, [focusReply]);

  return { reply, setReply, replyingTo, setReplyingTo, replyMention, setReplyMention, setFocusReply, replyInputRef, focusReplyInput };
}

export function useReplyActions({ reply, replyingTo, setReply, setReplyingTo, setReplyMention, setFocusReply, replyInputRef, selectedIdeaId, isAuthenticated, authReady, navigate, proposalMutation }: {
  reply: string; replyingTo: string; selectedIdeaId: string; isAuthenticated: boolean; authReady: boolean;
  setReply: Dispatch<SetStateAction<string>>; setReplyingTo: Dispatch<SetStateAction<string>>; setReplyMention: Dispatch<SetStateAction<string>>;
  setFocusReply: Dispatch<SetStateAction<boolean>>; replyInputRef: RefObject<HTMLTextAreaElement | null>;
  navigate: (page: "login") => void; proposalMutation: ReturnType<typeof useProposalMutations>["proposalMutation"];
}) {
  function submitReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reply.trim() || !selectedIdeaId) return;
    if (!isAuthenticated) { navigate("login"); return; }
    proposalMutation.mutate({ ideaId: selectedIdeaId, body: reply.trim(), proposalId: replyingTo });
  }
  function startReply(proposalId = "", mentionName = "") {
    if (authReady && !isAuthenticated) { navigate("login"); return; }
    setReplyingTo(proposalId);
    setReplyMention(mentionName);
    setReply("");
    if (replyInputRef.current) replyInputRef.current.focus();
    else setFocusReply(true);
  }
  function handleReplyKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!replyingTo || event.key !== "Backspace" || event.nativeEvent.isComposing) return;
    const input = event.currentTarget;
    if ((input.selectionStart ?? 0) !== 0 || (input.selectionEnd ?? 0) !== 0) return;
    event.preventDefault();
    setReplyingTo("");
    setReplyMention("");
  }
  return { submitReply, startReply, handleReplyKeyDown };
}
