"use client";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Idea, Page, Reaction } from "@/lib/contracts";
import { ApiError, request } from "./client";

type ImageUploadTicket = { storage_path: string; token: string; max_bytes: number };
type SignedImageUrl = { signed_url: string; expires_in: number };
export type IdeaImageAsset = SignedImageUrl & { position: number; storage_path: string };

function storagePathFromSignedUrl(signedUrl: string, ideaId: string, position: number) {
  const pathname = new URL(signedUrl).pathname;
  const marker = "/storage/v1/object/sign/idea-images/";
  const markerIndex = pathname.indexOf(marker);
  if (markerIndex >= 0) return decodeURIComponent(pathname.slice(markerIndex + marker.length));
  if (pathname.endsWith(`/__demo/images/${ideaId}/${position}`)) return `__demo/${ideaId}/${position}`;
  throw new ApiError("画像情報を読み込めませんでした。", 0);
}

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
  createImageUploadTicket: (ideaId: string, contentType: string) =>
    request<ImageUploadTicket>(`/api/ideas/${ideaId}/images/upload-url`, "POST", { content_type: contentType }),
  uploadIdeaImage: async (
    ideaId: string,
    file: File,
    onPathAllocated?: (path: string) => void,
    failureMessage = "画像をアップロードできませんでした。アイデアの下書きは保存されています。",
  ): Promise<string> => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) throw new ApiError("画像アップロードの準備ができていません。", 0);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new ApiError("JPEG、PNG、WebP画像を選んでください", 415);
    if (file.size > 10 * 1024 * 1024) throw new ApiError("画像は1枚10MB以下にしてください", 413);
    const ticket = await ideasApi.createImageUploadTicket(ideaId, file.type);
    onPathAllocated?.(ticket.storage_path);
    if (file.size > ticket.max_bytes) throw new ApiError("画像は10MB以下にしてください。", 413);
    const { error } = await supabase.storage.from("idea-images").uploadToSignedUrl(ticket.storage_path, ticket.token, file, { contentType: file.type, upsert: false });
    if (error) throw new ApiError(failureMessage, 0);
    return ticket.storage_path;
  },
  ideaImageUrl: (ideaId: string, position: number) => request<SignedImageUrl>(`/api/ideas/${ideaId}/images/${position}/signed-url`),
  ideaImageAsset: async (ideaId: string, position: number): Promise<IdeaImageAsset> => {
    const image = await request<SignedImageUrl>(`/api/ideas/${ideaId}/images/${position}/signed-url`);
    return { ...image, position, storage_path: storagePathFromSignedUrl(image.signed_url, ideaId, position) };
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
