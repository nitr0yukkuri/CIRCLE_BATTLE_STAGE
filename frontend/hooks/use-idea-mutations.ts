"use client";

import { errorMessage } from "@/components/core";
import { ideasApi } from "@/lib/api/ideas";
import type { Idea } from "@/lib/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Dispatch, RefObject, SetStateAction } from "react";

export function useIdeaMutations({ title, description, draftTags, selectedImages, savedDraftIdRef, setSavedDraftId, setActiveDraft, setTitle, setDescription, setDraftTags, setSelectedImages, setHomeTab, setEditingIdea, navigate, notify }: {
  title: string; description: string; draftTags: string[]; selectedImages: File[]; savedDraftIdRef: RefObject<string>;
  setSavedDraftId: Dispatch<SetStateAction<string>>; setTitle: Dispatch<SetStateAction<string>>; setDescription: Dispatch<SetStateAction<string>>;
  setActiveDraft: Dispatch<SetStateAction<Idea | null>>;
  setDraftTags: Dispatch<SetStateAction<string[]>>; setSelectedImages: Dispatch<SetStateAction<File[]>>; setHomeTab: Dispatch<SetStateAction<string>>;
  setEditingIdea: Dispatch<SetStateAction<Idea | null>>;
  navigate: (page: "detail" | "home", params?: { idea: string }) => void; notify: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const invalidateIdeas = () => queryClient.invalidateQueries({ queryKey: ["ideas"] });
  const likeMutation = useMutation({ mutationFn: ({ idea, active }: { idea: Idea; active: boolean }) => ideasApi.likeIdea(idea.id, active), onSuccess: invalidateIdeas, onError: error => notify(errorMessage(error)) });
  const saveMutation = useMutation({ mutationFn: ({ idea, active }: { idea: Idea; active: boolean }) => ideasApi.bookmarkIdea(idea.id, active), onSuccess: invalidateIdeas, onError: error => notify(errorMessage(error)) });
  const updateIdeaMutation = useMutation({
    mutationFn: async (input: {
      ideaId: string; title: string; description: string; tags: string[]; newImages: File[];
      imagePathsToKeep?: string[]; imagePathsToRemove: string[];
      original: { title: string; description: string; tags: string[]; imagePaths: string[] };
    }) => {
      const fields = { title: input.title, description: input.description, tags: input.tags };
      if (input.imagePathsToKeep === undefined) {
        await ideasApi.updateIdea(input.ideaId, fields);
        return { imageCleanupFailed: false };
      }

      const keepPaths = input.imagePathsToKeep;
      const allocatedPaths: string[] = [];
      const needsTemporaryRemoval = input.newImages.length > 0 && input.original.imagePaths.length + input.newImages.length > 5;
      if (needsTemporaryRemoval) await ideasApi.updateIdea(input.ideaId, { ...fields, image_paths: keepPaths });

      try {
        for (const file of input.newImages) {
          await ideasApi.uploadIdeaImage(input.ideaId, file, path => allocatedPaths.push(path), "画像をアップロードできませんでした。");
        }
        await ideasApi.updateIdea(input.ideaId, { ...fields, image_paths: [...keepPaths, ...allocatedPaths] });
      } catch (error) {
        if (needsTemporaryRemoval || allocatedPaths.length > 0) {
          await ideasApi.updateIdea(input.ideaId, {
            title: input.original.title, description: input.original.description, tags: input.original.tags,
            image_paths: input.original.imagePaths,
          }).catch(() => undefined);
          await ideasApi.deleteIdeaImageObjects(allocatedPaths).catch(() => undefined);
        }
        throw error;
      }

      let imageCleanupFailed = false;
      try { await ideasApi.deleteIdeaImageObjects(input.imagePathsToRemove); }
      catch { imageCleanupFailed = true; }
      return { imageCleanupFailed };
    },
    onSuccess: async ({ imageCleanupFailed }) => {
      await invalidateIdeas();
      setEditingIdea(null);
      notify(imageCleanupFailed ? "投稿から画像を外しましたが、画像ファイルを削除できませんでした" : "投稿を更新しました");
    },
    onError: error => notify(errorMessage(error)),
  });
  const closeRecruitmentMutation = useMutation({
    mutationFn: (ideaId: string) => ideasApi.closeRecruitment(ideaId),
    onSuccess: async () => { await invalidateIdeas(); notify("募集を終了しました"); },
    onError: error => notify(errorMessage(error)),
  });
  const deleteIdeaMutation = useMutation({
    mutationFn: ({ ideaId }: { ideaId: string; returnHome: boolean; isDraft?: boolean }) => ideasApi.deleteIdea(ideaId),
    onSuccess: async (_result, variables) => {
      await invalidateIdeas();
      await queryClient.invalidateQueries({ queryKey: ["teams"] });
      if (savedDraftIdRef.current === variables.ideaId) {
        savedDraftIdRef.current = "";
        setSavedDraftId(""); setActiveDraft(null); setTitle(""); setDescription(""); setDraftTags([]); setSelectedImages([]);
      }
      if (variables.returnHome) navigate("home");
      notify(variables.isDraft ? "下書きを削除しました" : "投稿を削除しました");
    },
    onError: error => notify(errorMessage(error)),
  });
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
      if (publish) return ideasApi.publishIdea(draft.id);
      return selectedImages.length ? ideasApi.idea(draft.id) : draft;
    },
    onSuccess: async (idea, publish) => {
      await invalidateIdeas();
      if (!publish) {
        savedDraftIdRef.current = "";
        setSavedDraftId(""); setActiveDraft(null); setTitle(""); setDescription(""); setDraftTags([]); setSelectedImages([]);
        notify("下書きを保存しました");
        return;
      }
      savedDraftIdRef.current = "";
      setSavedDraftId(""); setActiveDraft(null); setTitle(""); setDescription(""); setDraftTags([]); setSelectedImages([]); setHomeTab("新着");
      navigate("detail", { idea: idea.id });
      notify("アイデアを投稿しました");
    },
    onError: error => notify(errorMessage(error)),
  });
  return { likeMutation, saveMutation, updateIdeaMutation, closeRecruitmentMutation, deleteIdeaMutation, createIdeaMutation };
}
