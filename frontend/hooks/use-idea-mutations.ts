"use client";

import { errorMessage } from "@/components/core";
import { ideasApi } from "@/lib/api/ideas";
import type { Idea } from "@/lib/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Dispatch, RefObject, SetStateAction } from "react";

export function useIdeaMutations({ title, description, draftTags, selectedImages, savedDraftIdRef, setSavedDraftId, setTitle, setDescription, setDraftTags, setSelectedImages, setHomeTab, navigate, notify }: {
  title: string; description: string; draftTags: string[]; selectedImages: File[]; savedDraftIdRef: RefObject<string>;
  setSavedDraftId: Dispatch<SetStateAction<string>>; setTitle: Dispatch<SetStateAction<string>>; setDescription: Dispatch<SetStateAction<string>>;
  setDraftTags: Dispatch<SetStateAction<string[]>>; setSelectedImages: Dispatch<SetStateAction<File[]>>; setHomeTab: Dispatch<SetStateAction<string>>;
  navigate: (page: "detail", params: { idea: string }) => void; notify: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const invalidateIdeas = () => queryClient.invalidateQueries({ queryKey: ["ideas"] });
  const likeMutation = useMutation({ mutationFn: ({ idea, active }: { idea: Idea; active: boolean }) => ideasApi.likeIdea(idea.id, active), onSuccess: invalidateIdeas, onError: error => notify(errorMessage(error)) });
  const saveMutation = useMutation({ mutationFn: ({ idea, active }: { idea: Idea; active: boolean }) => ideasApi.bookmarkIdea(idea.id, active), onSuccess: invalidateIdeas, onError: error => notify(errorMessage(error)) });
  const createIdeaMutation = useMutation({
    mutationFn: async (publish: boolean) => {
      const input = { title: title.trim(), description: description.trim(), tags: draftTags };
      const draft = savedDraftIdRef.current ? await ideasApi.updateIdeaDraft(savedDraftIdRef.current, input) : await ideasApi.createIdea({ ...input, status: "draft", max_members: 4 });
      savedDraftIdRef.current = draft.id;
      setSavedDraftId(draft.id);
      for (const file of selectedImages) {
        await ideasApi.uploadIdeaImage(draft.id, file);
        setSelectedImages(files => files.filter(item => item !== file));
      }
      return publish ? ideasApi.publishIdea(draft.id) : draft;
    },
    onSuccess: async (idea, publish) => {
      await invalidateIdeas();
      if (!publish) { notify("下書きを保存しました"); return; }
      savedDraftIdRef.current = "";
      setSavedDraftId(""); setTitle(""); setDescription(""); setDraftTags([]); setSelectedImages([]); setHomeTab("新着");
      navigate("detail", { idea: idea.id });
      notify("アイデアを投稿しました");
    },
    onError: error => notify(errorMessage(error)),
  });
  return { likeMutation, saveMutation, createIdeaMutation };
}
