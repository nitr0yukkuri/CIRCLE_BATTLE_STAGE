import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (code && supabaseUrl && supabaseKey) {
    const cookieStore = await cookies();
    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (cookiesToSet) => {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        },
      },
    });
    try {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        const { data, error: userError } = await supabase.auth.getUser();
        const email = data.user?.email?.trim() ?? "";
        if (!userError && /^[^@]+@ecc\.ac\.jp$/i.test(email)) {
          return NextResponse.redirect(new URL("/?auth=success", requestUrl.origin));
        }
        await supabase.auth.signOut();
        return NextResponse.redirect(new URL("/?auth=domain-error", requestUrl.origin));
      }
    } catch {
      // Do not expose provider errors or authorization codes in the redirect.
    }
  }

  return NextResponse.redirect(new URL("/?auth=error", requestUrl.origin));
}
