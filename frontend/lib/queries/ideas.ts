import { queryOptions } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api";

export type IdeaFeedItem = {
  id: string;
  title: string;
  description: string;
  tags: string[];
  likes: number;
  replies: number;
  status: "recruiting" | "closed";
  created_at: string;
};

export type IdeaFeedPage = {
  items: IdeaFeedItem[];
  next_cursor: string | null;
};

export const ideaFeedQuery = (cursor?: string) =>
  queryOptions({
    queryKey: ["ideas", "feed", cursor ?? null],
    queryFn: () =>
      apiRequest<IdeaFeedPage>(`/api/ideas/feed${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`),
  });
