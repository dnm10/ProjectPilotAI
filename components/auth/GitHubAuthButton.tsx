'use client'

import React, { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'

function GitHubIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
        clipRule="evenodd"
      />
    </svg>
  )
}

interface GitHubAuthButtonProps {
  disabled?: boolean
  redirectPath?: string
  onStart?: () => void
  onError?: (message: string) => void
}

function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anonKey) return false
  if (
    url.includes('your-project') ||
    url.includes('your_supabase_url') ||
    url.includes('placeholder.supabase.co')
  ) {
    return false
  }
  return true
}

/**
 * Triggers Supabase GitHub OAuth sign-in and redirects back through /auth/callback.
 */
export function GitHubAuthButton({
  disabled = false,
  redirectPath = '/dashboard',
  onStart,
  onError,
}: GitHubAuthButtonProps) {
  const [isRedirecting, setIsRedirecting] = useState(false)

  const handleGitHubAuth = async () => {
    onStart?.()

    if (!isSupabaseConfigured()) {
      onError?.(
        'GitHub login requires Supabase configuration (NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY).'
      )
      return
    }

    setIsRedirecting(true)

    try {
      const callbackUrl = `${window.location.origin}/auth/callback?next=${encodeURIComponent(
        redirectPath
      )}`

      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'github',
        options: {
          redirectTo: callbackUrl,
        },
      })

      if (error) {
        setIsRedirecting(false)
        onError?.(error.message)
      }
    } catch {
      setIsRedirecting(false)
      onError?.('Unable to connect to GitHub. Please try again.')
    }
  }

  return (
    <button
      type="button"
      onClick={handleGitHubAuth}
      disabled={disabled || isRedirecting}
      className="w-full h-10 bg-white hover:bg-slate-50 border border-[#E2E8F0] text-[#0F172A] font-semibold text-[13.5px] rounded-lg transition-all shadow-xs flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer"
    >
      {isRedirecting ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin text-[#0F172A]" />
          <span>Connecting to GitHub...</span>
        </>
      ) : (
        <>
          <GitHubIcon className="w-4 h-4 text-[#0F172A]" />
          <span>Continue with GitHub</span>
        </>
      )}
    </button>
  )
}
