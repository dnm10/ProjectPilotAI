'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'
import { verifyMockLogin } from '@/lib/mockAuth'
import { AuthBrandPanel } from '@/components/auth/AuthBrandPanel'
import { GitHubAuthButton } from '@/components/auth/GitHubAuthButton'
import { Eye, EyeOff, Loader2 } from 'lucide-react'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function LoginPage() {
  const router = useRouter()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const oauthError = params.get('error')
    if (oauthError) {
      setErrorMessage(oauthError)
    }
  }, [])

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)

    const trimmedEmail = email.trim()
    if (!trimmedEmail) {
      setErrorMessage('Please enter your email address.')
      return
    }

    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setErrorMessage('Please enter a valid email address.')
      return
    }

    if (!password) {
      setErrorMessage('Please enter your password.')
      return
    }

    setIsLoading(true)

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail.toLowerCase(),
        password,
      })

      if (error) {
        const mockResult = verifyMockLogin(trimmedEmail, password)
        if (mockResult.success) {
          router.push('/dashboard')
          router.refresh()
          return
        }

        setIsLoading(false)
        setErrorMessage(error.message)
        return
      }

      router.push('/dashboard')
      router.refresh()
    } catch {
      const mockResult = verifyMockLogin(trimmedEmail, password)
      if (mockResult.success) {
        router.push('/dashboard')
        router.refresh()
        return
      }
      setIsLoading(false)
      setErrorMessage('Authentication failed. Please try again.')
    }
  }

  return (
    <main className="min-h-screen w-full bg-[#DCE4EE] flex items-center justify-center p-2.5 sm:p-4 md:p-6 font-sans antialiased selection:bg-[#4F46E5] selection:text-white">
      <div className="w-full max-w-[1040px] bg-white rounded-[20px] md:rounded-[24px] shadow-[0_20px_50px_-15px_rgba(15,23,42,0.14)] overflow-hidden grid grid-cols-1 lg:grid-cols-12 border border-[#E2E8F0]/70">
        
        {/* Left Brand Panel */}
        <AuthBrandPanel />

        {/* Right Login Panel */}
        <div className="lg:col-span-7 bg-[#F8FAFC] flex items-center justify-center p-5 sm:p-7 lg:p-10">
          <div className="w-full max-w-[390px] bg-white rounded-xl border border-[#E2E8F0] shadow-[0_6px_25px_rgb(0,0,0,0.03)] p-6 sm:p-7">

            {/* Header */}
            <div className="mb-5">
              <h2 className="text-[20px] font-bold text-[#0F172A] tracking-tight">
                Sign in
              </h2>
              <p className="text-[12.5px] text-[#64748B] mt-0.5">
                Access your workspace
              </p>
            </div>

            {/* Error Message */}
            {errorMessage && (
              <div className="mb-3.5 p-2.5 bg-red-50 border border-red-200 rounded-lg text-[12px] text-red-600 text-center leading-relaxed">
                {errorMessage}
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSignIn} className="space-y-3.5">
              <div>
                <label className="block text-[12px] font-semibold text-[#0F172A] mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  autoComplete="email"
                  className="w-full h-10 bg-white rounded-lg border border-[#E2E8F0] px-3 text-[13.5px] text-[#0F172A] placeholder-[#94A3B8] focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/15 outline-none transition-all"
                />
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#0F172A] mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    className="w-full h-10 bg-white rounded-lg border border-[#E2E8F0] pl-3 pr-10 text-[13.5px] text-[#0F172A] placeholder-[#94A3B8] focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/15 outline-none transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#94A3B8] hover:text-[#64748B] transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="pt-1">
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full h-10 bg-[#4F46E5] hover:bg-[#4338CA] text-white font-semibold text-[13.5px] rounded-lg transition-all shadow-xs flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>Signing in...</span>
                    </>
                  ) : (
                    <span>Sign In</span>
                  )}
                </button>
              </div>
            </form>

            {/* Divider */}
            <div className="relative my-4 flex items-center justify-center">
              <div className="w-full border-t border-[#E2E8F0]" />
              <span className="absolute bg-white px-2.5 text-[10.5px] font-medium text-[#94A3B8] uppercase tracking-wider">
                OR
              </span>
            </div>

            {/* Secondary Option */}
            <GitHubAuthButton
              disabled={isLoading}
              redirectPath="/dashboard"
              onStart={() => setErrorMessage(null)}
              onError={(message) => setErrorMessage(message)}
            />

            {/* Footer */}
            <p className="text-center text-[12px] text-[#64748B] mt-4">
              Don&apos;t have an account?{' '}
              <Link
                href="/signup"
                className="font-semibold text-[#4F46E5] hover:text-[#4338CA] hover:underline ml-1 transition-colors"
              >
                Sign Up
              </Link>
            </p>
          </div>
        </div>

      </div>
    </main>
  )
}