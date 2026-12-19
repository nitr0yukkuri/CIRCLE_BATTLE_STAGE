"use client";

import { errorMessage,Icon,LoadingState } from "@/components/shared";
import { ideasApi } from "@/lib/api/ideas";
import type { ConnectedPageState } from "@/screens/useConnectedPage";
import { useQuery } from "@tanstack/react-query";
import { useEffect,useRef,useState } from "react";

export function DraftListModal({ state }: { state: Pick<ConnectedPageState, "isAuthenticated" | "setShowDraftList" | "restoreDraft" | "deleteIdeaMutation"> }) {
  const { isAuthenticated, setShowDraftList, restoreDraft, deleteIdeaMutation } = state;
  const [isClosing, setIsClosing] = useState(false);
  const closeTimer = useRef<number | null>(null);
  const draftsQuery = useQuery({
    queryKey: ["ideas", "mine", "drafts"],
    queryFn: ideasApi.myDrafts,
    enabled: isAuthenticated,
  });

  useEffect(() => () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
  }, []);

  function closeDraftList(afterClose?: () => void) {
    if (isClosing) return;
    setIsClosing(true);
    const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 180;
    closeTimer.current = window.setTimeout(() => {
      afterClose?.();
      if (!afterClose) setShowDraftList(false);
      closeTimer.current = null;
    }, delay);
  }

  return <div className={`draft-list-overlay ${isClosing ? "is-closing" : ""}`} onMouseDown={event => { if (event.target === event.currentTarget) closeDraftList(); }}>
    <section className="draft-list-dialog" role="dialog" aria-modal="true" aria-labelledby="draft-list-title">
      <header className="draft-list-header"><h2 id="draft-list-title">下書き</h2><button type="button" aria-label="閉じる" onClick={() => closeDraftList()}><Icon name="close" size={20}/></button></header>
      {!isAuthenticated ? <p className="draft-list-message">下書きの確認にはログインが必要です。</p>
        : draftsQuery.isPending ? <LoadingState>下書きを読み込んでいます…</LoadingState>
        : draftsQuery.isError ? <p className="draft-list-error">{errorMessage(draftsQuery.error)}</p>
        : draftsQuery.data?.length ? <div className="draft-list-items">{draftsQuery.data.map(draft => <div className="draft-list-row" key={draft.id}>
          <button type="button" className="draft-list-item" onClick={() => closeDraftList(() => restoreDraft(draft))}><b>{draft.title}</b><span>{draft.description}</span></button>
          <button type="button" className="draft-delete-button" aria-label={`下書き「${draft.title}」を削除`} disabled={deleteIdeaMutation.isPending}
            onClick={() => { if (window.confirm(`「${draft.title}」の下書きを削除しますか？\nこの操作は取り消せません。`)) deleteIdeaMutation.mutate({ ideaId: draft.id, returnHome: false, isDraft: true }); }}>
            <Icon name="trash" size={15}/>削除
          </button>
        </div>)}</div>
        : <p className="draft-list-message">保存した下書きはありません。</p>}
    </section>
  </div>;
}
