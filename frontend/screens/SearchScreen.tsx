"use client";

import { EmptyState,errorMessage,Icon,LoadingState,SearchBox,TagPicker } from "@/components/shared";
import { tagOptions } from "@/screens/constants";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function SearchScreen({ state }: { state: Pick<ConnectedPageState, "query" | "setQuery" | "selectedTags" | "notify" | "toggleTag" | "hasSearchCriteria" | "searchState" | "searchResults" | "renderFeed"> }) {
  const { query, setQuery, selectedTags, notify, toggleTag, hasSearchCriteria, searchState, searchResults, renderFeed } = state;
  return (<>
        <div className="search-controls-sticky">
          <SearchBox value={query} onChange={setQuery} placeholder="アイデアを検索" clearable/>
          <TagPicker tags={tagOptions} selected={selectedTags} onToggle={toggleTag}/>
        </div>
        {!hasSearchCriteria ? <EmptyState title="アイデアを検索してみましょう" detail="キーワードを入力するか、タグを選んで検索できます。"/>
          : searchState.isPending ? <LoadingState>検索しています…</LoadingState>
          : searchState.isLoadingError ? <EmptyState title="検索に失敗しました" detail={errorMessage(searchState.error)}/> : <>
            <div className="result-row"><span>検索結果 <b>{searchResults.length}</b>件</span><button onClick={() => notify("おすすめ順で表示中")}>おすすめ順 <Icon name="chevronDown" size={14}/></button></div>
            {searchResults.length > 0 && renderFeed(searchResults, "search-results")}
            {!searchResults.length && !searchState.hasNextPage && <EmptyState title="アイデアが見つかりません" detail="検索語やタグを変えてみてください。"/>}
            {searchState.isFetchNextPageError && <p className="auth-error" role="alert">{errorMessage(searchState.error)}</p>}
            {searchState.hasNextPage && <button className="text-link search-more" disabled={searchState.isFetching}
              onClick={() => void searchState.fetchNextPage()}>{searchState.isFetchingNextPage ? "読み込んでいます…" : "検索結果をさらに表示"}</button>}
          </>}
      </>);
}
