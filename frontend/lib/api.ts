"use client";

import { ideasApi } from "./api/ideas";
import { proposalsApi } from "./api/proposals";
import { applicationsApi } from "./api/applications";
import { teamsApi } from "./api/teams";
import { notificationsApi } from "./api/notifications";
import { usersApi } from "./api/users";

export { ApiError, apiRequest, jsonBody } from "./api/client";

export const sparkApi = {
  ...ideasApi,
  ...proposalsApi,
  ...applicationsApi,
  ...teamsApi,
  ...notificationsApi,
  ...usersApi,
};
