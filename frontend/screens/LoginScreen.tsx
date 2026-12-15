"use client";
import type { ConnectedPageState } from "@/screens/useConnectedPage";
export function LoginScreen({ state }: { state: Pick<ConnectedPageState, "authPending" | "authError" | "navigate" | "signInWithMicrosoft"> }) {
  const { authPending, authError, navigate, signInWithMicrosoft } = state;
  return <main className="viewport"><section className="app-shell login-shell"><div className="login-content"><div className="login-brand"><h1>Waku</h1><p className="eyebrow">ECC_IoT部内用アイデアSNS</p></div><p className="login-copy">学校のメールアドレスでログインしてください</p><button className="primary-button microsoft-button" disabled={authPending} onClick={signInWithMicrosoft}><span className="microsoft-mark"><i/><i/><i/><i/></span>{authPending ? "接続中…" : "Microsoftアカウントでログイン"}</button>{authError && <p className="auth-error" role="alert">{authError}</p>}<button className="text-link" onClick={() => navigate("home")}>ログインせずにデモを見る</button></div></section></main>;
}
