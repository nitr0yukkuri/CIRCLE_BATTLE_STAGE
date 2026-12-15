"use client";

import { OwnerApplications } from "@/components/shared";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function DetailOwnerScreen({ state }: { state: Pick<ConnectedPageState, "ideaApplications" | "approveApplicationMutation" | "rejectApplicationMutation"> }) {
  const { ideaApplications, approveApplicationMutation, rejectApplicationMutation } = state;
  return (<OwnerApplications loading={ideaApplications.isPending} applications={ideaApplications.data ?? []} onApprove={id => approveApplicationMutation.mutate(id)} onReject={id => rejectApplicationMutation.mutate(id)}/>);
}
