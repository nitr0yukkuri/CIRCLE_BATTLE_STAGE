"use client";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Idea, Page, Reaction } from "@/lib/contracts";
import { ApiError, request } from "./client";

type ImagePath = { storage_path: string; max_bytes: number };
type SignedImageUrl = { signed_url: string; expires_in: number };
export type IdeaImageAsset = Omit<SignedImageUrl, "signed_url"> & { signed_url: string | null; position: number; storage_path: string };

function requestMyIdeas(cursor: string | null = null, limit = 20) {
  return request<Page<Idea>>(`/api/ideas/mine/list?limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
}

async function requestAllMyIdeas() {
  const ideas: Idea[] = [];
  let cursor: string | null = null;
  do {
    const page = await requestMyIdeas(cursor, 100);
    ideas.push(...page.items);
    cursor = page.next_cursor;
  } while (cursor);
  return ideas;
}

export const ideasApi = {
  feed: (sort: "recommended" | "new" = "recommended") => request<Page<Idea>>(`/api/ideas/feed?sort=${sort}`),
  tagFeed: (cursor: string | null) => request<Page<Idea>>(`/api/ideas/feed?sort=recommended&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`),
  searchIdeas: (query: string, cursor?: string | null) =>
    request<Page<Idea>>(`/api/ideas/search?q=${encodeURIComponent(query)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`),
  idea: (id: string) => request<Idea>(`/api/ideas/${encodeURIComponent(id)}`),
  myIdeas: () => requestMyIdeas(),
  allMyIdeas: requestAllMyIdeas,
  myDrafts: async () => (await requestAllMyIdeas()).filter(idea => idea.status === "draft"),
  bookmarks: () => request<Page<Idea>>("/api/me/bookmarks"),
  createIdea: (input: { title: string; description: string; tags: string[]; status: "draft" | "recruiting"; max_members: number }) =>
    request<Idea>("/api/ideas", "POST", input),
  updateIdeaDraft: (id: string, input: { title: string; description: string; tags: string[] }) =>
    request<Idea>(`/api/ideas/${id}`, "PATCH", input),
  updateIdea: (id: string, input: { title: string; description: string; tags: string[]; image_paths?: string[] }) =>
    request<Idea>(`/api/ideas/${id}`, "PATCH", input),
  closeRecruitment: (id: string) => request<Idea>(`/api/ideas/${id}`, "PATCH", { status: "closed" }),
  deleteIdea: (id: string) => request<void>(`/api/ideas/${id}`, "DELETE"),
  publishIdea: (ideaId: string) => request<Idea>(`/api/ideas/${ideaId}`, "PATCH", { status: "recruiting" }),
  createImageUploadPath: (ideaId: string, contentType: string) =>
    request<ImagePath>(`/api/ideas/${ideaId}/images/upload-path`, "POST", { content_type: contentType }),
  uploadIdeaImage: async (
    ideaId: string,
    file: File,
  ): Promise<string> => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) throw new ApiError("画像アップロードの準備ができていません。", 0);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new ApiError("JPEG、PNG、WebP画像を選んでください", 415);
    if (file.size > 10 * 1024 * 1024) throw new ApiError("画像は1枚10MB以下にしてください", 413);
    const target = await ideasApi.createImageUploadPath(ideaId, file.type);
    if (file.size > target.max_bytes) throw new ApiError("画像は10MB以下にしてください。", 413);
    const { error } = await supabase.storage.from("idea-images").upload(target.storage_path, file, { contentType: file.type, upsert: false });
    if (error) throw new ApiError("画像をアップロードできませんでした。ログイン状態と通信を確認してください。", 0);
    return target.storage_path;
  },
  ideaImagePath: (ideaId: string, position: number) => request<ImagePath>(`/api/ideas/${ideaId}/images/${position}/path`),
  ideaImageUrl: async (ideaId: string, position: number): Promise<SignedImageUrl> => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) throw new ApiError("画像の読み込み準備ができていません。", 0);
    const { storage_path } = await ideasApi.ideaImagePath(ideaId, position);
    const { data, error } = await supabase.storage.from("idea-images").createSignedUrl(storage_path, 3600);
    if (error || !data?.signedUrl) throw new ApiError("画像を読み込めませんでした。", 0);
    return { signed_url: data.signedUrl, expires_in: 3600 };
  },
  ideaImageAsset: async (ideaId: string, position: number): Promise<IdeaImageAsset> => {
    const { storage_path } = await ideasApi.ideaImagePath(ideaId, position);
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return { signed_url: null, expires_in: 0, position, storage_path };
    try {
      const { data, error } = await supabase.storage.from("idea-images").createSignedUrl(storage_path, 3600);
      return { signed_url: error ? null : data?.signedUrl ?? null, expires_in: 3600, position, storage_path };
    } catch {
      return { signed_url: null, expires_in: 0, position, storage_path };
    }
  },
  deleteUnattachedIdeaImages: async (ideaId: string, paths: string[]) => {
    if (!paths.length) return;
    // A failed response can arrive after the update committed. Check the
    // current references before deleting anything from Storage.
    const idea = await ideasApi.idea(ideaId);
    const attached = await Promise.all(idea.image_positions.map(async position => (await ideasApi.ideaImagePath(ideaId, position)).storage_path));
    await ideasApi.deleteIdeaImageObjects(paths.filter(path => !attached.includes(path)));
  },
  deleteIdeaImageObjects: async (paths: string[]) => {
    const storagePaths = paths.filter(path => !path.startsWith("__demo/"));
    if (!storagePaths.length) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) throw new ApiError("画像削除の準備ができていません。", 0);
    const { error } = await supabase.storage.from("idea-images").remove(storagePaths);
    if (error) throw new ApiError("投稿は更新されましたが、画像ファイルを削除できませんでした。", 0);
  },
  likeIdea: (id: string, active: boolean) => request<Reaction>(`/api/ideas/${id}/likes`, active ? "PUT" : "DELETE"),
  bookmarkIdea: (id: string, active: boolean) => request<Reaction>(`/api/ideas/${id}/bookmarks`, active ? "PUT" : "DELETE"),
};
