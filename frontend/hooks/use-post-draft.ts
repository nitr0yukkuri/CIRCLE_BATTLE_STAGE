"use client";

import type { Idea } from "@/lib/contracts";
import { useRef,useState } from "react";

export function usePostDraft() {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [draftTags, setDraftTags] = useState<string[]>([]);
  const [editingIdea, setEditingIdea] = useState<Idea | null>(null);
  const [selectedImages, setSelectedImages] = useState<File[]>([]);
  const [savedDraftId, setSavedDraftId] = useState("");
  const [activeDraft, setActiveDraft] = useState<Idea | null>(null);
  const [showDraftList, setShowDraftList] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const savedDraftIdRef = useRef("");

  function restoreDraft(idea: Idea) {
    savedDraftIdRef.current = idea.id;
    setSavedDraftId(idea.id);
    setActiveDraft(idea);
    setTitle(idea.title);
    setDescription(idea.description);
    setDraftTags(idea.tags);
    setSelectedImages([]);
    setShowDraftList(false);
  }
  function selectImages(files: FileList | null, notify: (message: string) => void) {
    if (!files) return;
    const next = Array.from(files);
    const savedImageCount = activeDraft?.id === savedDraftId ? activeDraft.image_positions.length : 0;
    if (savedImageCount + selectedImages.length + next.length > 5) { notify("画像は最大5枚までです"); return; }
    if (next.some(file => !["image/jpeg", "image/png", "image/webp"].includes(file.type))) { notify("JPEG、PNG、WebP画像を選んでください"); return; }
    if (next.some(file => file.size > 10 * 1024 * 1024)) { notify("画像は1枚10MB以下にしてください"); return; }
    setSelectedImages(current => [...current, ...next]);
  }
  return { title, setTitle, description, setDescription, draftTags, setDraftTags, editingIdea, setEditingIdea,
    selectedImages, setSelectedImages, savedDraftId, setSavedDraftId, activeDraft, setActiveDraft,
    showDraftList, setShowDraftList, fileRef, savedDraftIdRef, restoreDraft, selectImages };
}
