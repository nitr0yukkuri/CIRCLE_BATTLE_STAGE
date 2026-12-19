const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { QueryClient, QueryClientProvider } = require("@tanstack/react-query");

// Load the client components without starting Next.js or contacting any services.
const frontend = path.resolve(__dirname, "..");
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  const resolved = request.startsWith("@/") ? path.join(frontend, request.slice(2)) : request;
  return resolveFilename.call(this, resolved, ...args);
};
for (const extension of [".ts", ".tsx"]) {
  require.extensions[extension] = (module, filename) => {
    const source = fs.readFileSync(filename, "utf8");
    const compiled = ts.transpileModule(source, { compilerOptions: {
      module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    }, fileName: filename });
    module._compile(compiled.outputText, filename);
  };
}
const load = Module._load;
Module._load = function (request, ...args) {
  if (request === "@/lib/api") return {
    ApiError: class extends Error {},
    sparkApi: { idea: async () => { throw new Error("Unexpected request"); }, ideaImageUrl: async () => { throw new Error("Unexpected request"); } },
  };
  if (request === "@/lib/api/teams") return { teamsApi: {} };
  return load.call(this, request, ...args);
};

const { TeamIdeaScreen } = require("../screens/TeamIdeaScreen.tsx");
const { TalkScreen } = require("../screens/TalkScreen.tsx");
const { GroupsScreen } = require("../screens/GroupsScreen.tsx");
const { ApplicationsScreen } = require("../screens/ApplicationsScreen.tsx");
const { NotificationsScreen } = require("../screens/NotificationsScreen.tsx");
const { IdeaImageGallery } = require("../components/core.tsx");
const { isDatabaseQuotaError, pollingDelay, shouldRetryQuery } = require("../lib/query-polling.ts");

test("quota errors defer polling until the next UTC day and are not retried", () => {
  const quota = { status: 503, code: "database_quota_exceeded" };
  const now = Date.parse("2026-12-19T23:59:00Z");
  assert.equal(isDatabaseQuotaError(quota), true);
  assert.equal(pollingDelay(quota, 60_000, now), 65_000);
  assert.equal(shouldRetryQuery(0, quota), false);
  assert.equal(shouldRetryQuery(0, { status: 401 }), false);
  assert.equal(shouldRetryQuery(0, { status: 500 }), true);
  assert.equal(pollingDelay(new Error("offline"), 60_000, now), 300_000);
});

function render(component, state, seed = () => {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, staleTime: Infinity } } });
  seed(client);
  return renderToStaticMarkup(React.createElement(QueryClientProvider, { client }, React.createElement(component, { state })));
}

test("team idea displays its background and attached images", () => {
  const idea = { id: "idea-1", title: "企画", description: "説明", background: "解決したい課題", tags: ["Web"], image_positions: [0] };
  const html = render(TeamIdeaScreen, { teamDetail: { data: { idea_id: idea.id }, isPending: false }, me: {} }, client => {
    client.setQueryData(["ideas", "detail", idea.id], idea);
    client.setQueryData(["ideas", idea.id, "signed-image", 0], { signed_url: "https://example.test/image.png" });
  });
  assert.match(html, /解決したい課題/);
  assert.match(html, /https:\/\/example\.test\/image\.png/);
  assert.match(html, /Web/);
});

test("a failed image request shows a retry instead of hiding the image", () => {
  const idea = { id: "idea-2", title: "企画", image_positions: [0] };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false } } });
  const query = client.getQueryCache().build(client, { queryKey: ["ideas", idea.id, "signed-image", 0] });
  query.setState({ ...query.state, status: "error", error: new Error("offline"), fetchStatus: "idle" });
  const errorHtml = renderToStaticMarkup(React.createElement(QueryClientProvider, { client }, React.createElement(IdeaImageGallery, { idea })));
  assert.match(errorHtml, /画像を読み込めませんでした/);
  assert.match(errorHtml, /再試行/);
});

test("failed talk and group queries do not show empty states", () => {
  const failure = { isLoadingError: true, isFetching: false };
  const talk = render(TalkScreen, { teamDetail: {}, teamMessages: failure, messages: [], me: {} });
  assert.match(talk, /トークを読み込めませんでした/);
  assert.match(talk, /再試行/);
  assert.doesNotMatch(talk, /トークを始めましょう/);
  const groups = render(GroupsScreen, { isAuthenticated: true, groupQuery: "", teams: failure, notifications: {} });
  assert.match(groups, /グループを読み込めませんでした/);
  assert.doesNotMatch(groups, /参加中のチームはありません/);
});

test("a successful empty group list still shows the empty state", () => {
  const html = render(GroupsScreen, { isAuthenticated: true, groupQuery: "", teams: { data: [], isPending: false }, notifications: {} });
  assert.match(html, /参加中のチームはありません/);
  assert.doesNotMatch(html, /読み込めませんでした/);
});

test("failed application and invitation requests are not reported as empty", () => {
  const applications = render(ApplicationsScreen, {
    isAuthenticated: true, authReady: false,
    applications: { isPending: false, isError: true, error: new Error("offline") },
  });
  assert.match(applications, /申請を読み込めませんでした/);
  assert.doesNotMatch(applications, /保留中の申請はありません/);

  const notifications = render(NotificationsScreen, {
    isAuthenticated: true, myIdeas: { isSuccess: true, data: { items: [] } },
    invitations: { isError: true, error: new Error("offline") }, notifications: { isSuccess: true },
    invitationItems: [], notificationItems: [],
  });
  assert.match(notifications, /招待を読み込めませんでした/);
  assert.doesNotMatch(notifications, /通知はありません/);
});
