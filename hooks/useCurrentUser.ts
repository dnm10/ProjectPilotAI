'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import { getMockSession } from '@/lib/mockAuth'

export interface CurrentUserProfile {
  name: string
  subtitle: string
  initials: string
  email?: string
  avatarUrl?: string
}

export const DEFAULT_CURRENT_USER: CurrentUserProfile = {
  name: 'Team Zenith',
  subtitle: 'Lead Developer',
  initials: 'TZ',
}

function getInitials(name: string): string {
  const cleaned = name.trim()
  if (!cleaned) return 'PP'
  const parts = cleaned.split(/\s+/)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }
  return cleaned.slice(0, 2).toUpperCase()
}

/**
 * Resolves the active authenticated user from Supabase Auth (and public.profiles)
 * with fallback to the local mock auth session.
 */
export function useCurrentUser() {
  const [currentUser, setCurrentUser] = useState<CurrentUserProfile>(DEFAULT_CURRENT_USER)

  useEffect(() => {
    let isMounted = true

    async function loadCurrentUser() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser()

        if (user) {
          const metadata = user.user_metadata || {}
          let profile: {
            full_name?: string | null
            email?: string | null
            role?: string | null
            github_username?: string | null
          } | null = null

          try {
            const { data } = await supabase
              .from('profiles')
              .select('full_name, email, role, github_username')
              .eq('id', user.id)
              .maybeSingle()
            profile = data
          } catch {
            // Fallback to auth metadata if profile query fails
          }

          const githubUsername: string | undefined =
            profile?.github_username ||
            metadata.user_name ||
            metadata.preferred_username ||
            undefined

          const displayName: string =
            profile?.full_name ||
            metadata.full_name ||
            metadata.name ||
            githubUsername ||
            user.email?.split('@')[0] ||
            'User'

          const roleLabel = profile?.role
            ? `${profile.role.charAt(0).toUpperCase()}${profile.role.slice(1)}`
            : ''

          const subtitle = githubUsername
            ? `@${githubUsername}`
            : roleLabel || user.email || 'Member'

          if (isMounted) {
            setCurrentUser({
              name: displayName,
              subtitle,
              initials: getInitials(displayName),
              email: profile?.email || user.email || undefined,
              avatarUrl:
                typeof metadata.avatar_url === 'string'
                  ? metadata.avatar_url
                  : undefined,
            })
          }
          return
        }
      } catch {
        // Fallback to mock session
      }

      const mockUser = getMockSession()
      if (mockUser && isMounted) {
        setCurrentUser({
          name: mockUser.name,
          subtitle: mockUser.email,
          initials: getInitials(mockUser.name),
          email: mockUser.email,
        })
      }
    }

    loadCurrentUser()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      loadCurrentUser()
    })

    return () => {
      isMounted = false
      subscription.unsubscribe()
    }
  }, [])

  return { currentUser }
}
