"use client";

import { ApplicationCollection,EmptyState } from "@/components/shared";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function ApplicationsScreen({ state }: { state: Pick<ConnectedPageState, "isAuthenticated" | "applications" | "withdrawApplicationMutation" | "openIdeaById"> }) {
  const { isAuthenticated, applications, withdrawApplicationMutation, openIdeaById } = state;
  return ((isAuthenticated ? <ApplicationCollection loading={applications.isPending} applications={applications.data ?? []} onOpen={openIdeaById} onWithdraw={id => withdrawApplicationMutation.mutate(id)}/> : <EmptyState title="保留中の申請を見るにはログインしてください" detail="ログイン後に申請の確認や取り消しができます。"/>));
}
