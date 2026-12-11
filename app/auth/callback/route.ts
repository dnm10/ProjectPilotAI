import { NextResponse } from 'next/server'
import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { cookies } from 'next/headers'
import type { User } from '@supabase/supabase-js'

function sanitizeRedirectPath(rawPath: string | null): string {
  if (!rawPath || !rawPath.startsWith('/') || rawPath.startsWith('//')) {
    return '/dashboard'
  }
  return rawPath
}

async function syncGitHubProfile(
  supabase: ReturnType<typeof createServerClient>,
  user: User
) {
  try {
    const metadata = user.user_metadata || {}
    const githubUsername: string | null =
      metadata.user_name || metadata.preferred_username || null
    const fullName: string =
      metadata.full_name ||
      metadata.name ||
      githubUsername ||
      user.email?.split('@')[0] ||
      'GitHub User'
    const email: string | null = user.email || metadata.email || null

    const { data: existingProfile, error: selectError } = await supabase
      .from('profiles')
      .select('id, github_username')
      .eq('id', user.id)
      .maybeSingle()

    if (selectError) {
      return
    }

    if (!existingProfile) {
      await supabase.from('profiles').insert({
        id: user.id,
        full_name: fullName,
        email,
        github_username: githubUsername,
      })
    } else if (githubUsername && !existingProfile.github_username) {
      await supabase
        .from('profiles')
        .update({ github_username: githubUsername })
        .eq('id', user.id)
    }
  } catch {
    // Non-critical profile sync fallback
  }
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const nextPath = sanitizeRedirectPath(searchParams.get('next'))
  const oauthError =
    searchParams.get('error_description') || searchParams.get('error')

  const forwardedHost = request.headers.get('x-forwarded-host')
  const isLocalEnv = process.env.NODE_ENV === 'development'
  const baseUrl =
    !isLocalEnv && forwardedHost ? `https://${forwardedHost}` : origin

  if (oauthError) {
    return NextResponse.redirect(
      `${baseUrl}/login?error=${encodeURIComponent(oauthError)}`
    )
  }

  if (!code) {
    return NextResponse.redirect(
      `${baseUrl}/login?error=${encodeURIComponent(
        'GitHub authentication failed: missing authorization code.'
      )}`
    )
  }

  const cookieStore = cookies()
  const pendingCookies: {
    name: string
    value: string
    options: CookieOptions
  }[] = []
  let pendingHeaders: Record<string, string> = {}

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet, headers) {
          pendingCookies.push(...cookiesToSet)
          pendingHeaders = headers
        },
      },
    }
  )

  const { data, error } = await supabase.auth.exchangeCodeForSession(code)

  if (error || !data.user) {
    const message =
      error?.message || 'Unable to complete GitHub sign-in. Please try again.'
    return NextResponse.redirect(
      `${baseUrl}/login?error=${encodeURIComponent(message)}`
    )
  }

  await syncGitHubProfile(supabase, data.user)

  const response = NextResponse.redirect(`${baseUrl}${nextPath}`)

  pendingCookies.forEach(({ name, value, options }) => {
    response.cookies.set(name, value, options)
  })
  Object.entries(pendingHeaders).forEach(([key, value]) => {
    response.headers.set(key, value)
  })

  return response
}
