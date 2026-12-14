import { queryOptions } from "@tanstack/react-query";
import { sparkApi } from "@/lib/api";

export const ideaFeedQuery = (sort: "recommended" | "new" = "recommended") =>
  queryOptions({ queryKey: ["ideas", "feed", sort], queryFn: () => sparkApi.feed(sort) });

export const ideaSearchQuery = (term: string) =>
  queryOptions({ queryKey: ["ideas", "search", term], queryFn: () => sparkApi.searchIdeas(term), enabled: term.trim().length > 0 });

export const ideaDetailQuery = (id: string) =>
  queryOptions({ queryKey: ["ideas", "detail", id], queryFn: () => sparkApi.idea(id), enabled: Boolean(id) });

export const myIdeasQuery = () =>
  queryOptions({ queryKey: ["ideas", "mine"], queryFn: () => sparkApi.myIdeas() });

export const bookmarksQuery = () =>
  queryOptions({ queryKey: ["ideas", "bookmarks"], queryFn: () => sparkApi.bookmarks() });

export const proposalsQuery = (ideaId: string) =>
  queryOptions({ queryKey: ["ideas", ideaId, "proposals"], queryFn: () => sparkApi.proposals(ideaId), enabled: Boolean(ideaId) });

export const proposalRepliesQuery = (proposalId: string) =>
  queryOptions({ queryKey: ["proposals", proposalId, "replies"], queryFn: () => sparkApi.proposalReplies(proposalId), enabled: Boolean(proposalId) });
