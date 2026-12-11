import React from 'react'
import Image from 'next/image'

// Brand Logo Icon Component
export function BrandBarLogo({ className = 'w-6 h-6' }: { className?: string; light?: boolean }) {
  return (
    <div className={`relative flex items-center justify-center shrink-0 ${className}`}>
      <Image
        src="/favicon-proj.png"
        alt="ProjectPilot AI Logo"
        width={32}
        height={32}
        className="w-full h-full object-contain rounded-sm"
        priority
      />
    </div>
  )
}

// Mountain Path Illustration Component
function MountainPathIllustration() {
  return (
    <div className="absolute right-0 bottom-0 w-full max-w-[280px] h-[160px] pointer-events-none select-none overflow-hidden opacity-80">
      <svg
        viewBox="0 0 360 230"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full object-cover"
      >
        <defs>
          <linearGradient id="skyGlowAuth" x1="180" y1="0" x2="180" y2="230" gradientUnits="userSpaceOnUse">
            <stop stopColor="#38BDF8" stopOpacity="0.15" />
            <stop offset="0.6" stopColor="#1E3A8A" stopOpacity="0.05" />
            <stop offset="1" stopColor="#0F172A" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="mountainBackAuth" x1="180" y1="40" x2="180" y2="230" gradientUnits="userSpaceOnUse">
            <stop stopColor="#1E3A6C" />
            <stop offset="1" stopColor="#0F1F3D" />
          </linearGradient>
          <linearGradient id="mountainMidAuth" x1="240" y1="50" x2="240" y2="230" gradientUnits="userSpaceOnUse">
            <stop stopColor="#18315B" />
            <stop offset="1" stopColor="#0A152A" />
          </linearGradient>
          <linearGradient id="mountainFrontAuth" x1="180" y1="90" x2="180" y2="230" gradientUnits="userSpaceOnUse">
            <stop stopColor="#132749" />
            <stop offset="1" stopColor="#070E1C" />
          </linearGradient>
          <linearGradient id="pathGradientAuth" x1="280" y1="65" x2="160" y2="230" gradientUnits="userSpaceOnUse">
            <stop stopColor="#93C5FD" stopOpacity="0.9" />
            <stop offset="0.4" stopColor="#60A5FA" stopOpacity="0.7" />
            <stop offset="1" stopColor="#3B82F6" stopOpacity="0.4" />
          </linearGradient>
        </defs>

        <circle cx="280" cy="70" r="90" fill="url(#skyGlowAuth)" />
        <path d="M100 230L200 90L290 180L360 110V230H100Z" fill="url(#mountainBackAuth)" opacity="0.7" />
        <path d="M130 230L280 65L360 150V230H130Z" fill="url(#mountainMidAuth)" />
        <path d="M0 230L90 140L210 230H0Z" fill="url(#mountainFrontAuth)" opacity="0.95" />
        <path d="M210 230L310 135L360 180V230H210Z" fill="url(#mountainFrontAuth)" />

        <path
          d="M150 230C180 215 210 195 215 175C220 155 190 145 220 120C245 100 265 85 280 66"
          stroke="url(#pathGradientAuth)"
          strokeWidth="5"
          strokeLinecap="round"
          fill="none"
        />
      </svg>
    </div>
  )
}

export function AuthBrandPanel() {
  return (
    <div className="lg:col-span-5 bg-gradient-to-b from-[#11254A] via-[#1F3864] to-[#152B52] p-7 sm:p-8 text-white relative flex flex-col justify-between min-h-[240px] lg:min-h-[480px] overflow-hidden">
      {/* Top Brand Header */}
      <div className="relative z-10 flex items-center gap-2.5">
        <BrandBarLogo className="h-6" light />
        <span className="text-[17px] font-bold tracking-tight text-white">
          ProjectPilot AI
        </span>
      </div>

      {/* Minimal Headline */}
      <div className="relative z-10 my-auto py-8">
        <h1 className="text-[24px] sm:text-[26px] font-bold text-white tracking-tight leading-snug">
          Plan smarter.
          <br />
          <span className="text-[#93C5FD]">Ship with clarity.</span>
        </h1>
        <p className="text-[13px] text-white/70 mt-2.5 max-w-[260px] leading-relaxed">
          Sprint planning, delivery risks, and team workload in one workspace.
        </p>
      </div>

      <div className="h-4" />
      <MountainPathIllustration />
    </div>
  )
}
