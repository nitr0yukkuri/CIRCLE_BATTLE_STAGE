"use client";

import { ideasApi } from "@/lib/api/ideas";
import { bookmarksQuery, ideaDetailQuery, ideaFeedQuery, myIdeasQuery, proposalRepliesQuery, proposalsQuery } from "@/lib/queries/ideas";
import { useInfiniteQuery, useQueries, useQuery } from "@tanstack/react-query";

export function useIdeaQueries({ homeTab, query, selectedTags, selectedIdeaId, isAuthenticated, authReady, isSearch }: {
  homeTab: string; query: string; selectedTags: string[]; selectedIdeaId: string;
  isAuthenticated: boolean; authReady: boolean; isSearch: boolean;
}) {
  const feedQuery = useQuery(ideaFeedQuery(homeTab === "新着" ? "new" : "recommended"));
  const searchTerm = query.trim();
  const hasSearchCriteria = Boolean(searchTerm || selectedTags.length);
  const searchState = useInfiniteQuery({
    queryKey: ["ideas", "search-pages", searchTerm],
    queryFn: ({ pageParam }) => searchTerm ? ideasApi.searchIdeas(searchTerm, pageParam) : ideasApi.tagFeed(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: lastPage => lastPage.next_cursor,
    enabled: isSearch && hasSearchCriteria,
  });
  const detailQuery = useQuery(ideaDetailQuery(selectedIdeaId));
  const proposals = useQuery(proposalsQuery(selectedIdeaId));
  const proposalItems = [...(proposals.data ?? [])].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  const threadQueries = useQueries({ queries: proposalItems.map(proposal => proposalRepliesQuery(proposal.id)) });
  const myIdeas = useQuery({ ...myIdeasQuery(), enabled: isAuthenticated && authReady });
  const savedIdeas = useQuery({ ...bookmarksQuery(), enabled: isAuthenticated && authReady });
  return { feedQuery, hasSearchCriteria, searchState, detailQuery, proposals, proposalItems, threadQueries, myIdeas, savedIdeas };
}
