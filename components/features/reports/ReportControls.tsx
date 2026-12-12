'use client'

import React, { useState } from 'react'
import { useReportStore } from '@/store/useReportStore'
import { getMondayDateString, type ReportWeekOption } from '@/lib/api/reports'
import { Calendar, Code, Briefcase, ChevronDown, RefreshCw, Loader2 } from 'lucide-react'

interface ReportControlsProps {
  availableWeeks: ReportWeekOption[]
  isGenerating?: boolean
  onGenerateReport: (weekStart: string) => void
}

export default function ReportControls({
  availableWeeks = [],
  isGenerating = false,
  onGenerateReport,
}: ReportControlsProps) {
  const { selectedWeek, activeAudience, setSelectedWeek, setActiveAudience } = useReportStore()
  const [customDate, setCustomDate] = useState('')

  const handleCustomWeekPick = (rawDate: string) => {
    setCustomDate(rawDate)
    if (!rawDate) return
    const monday = getMondayDateString(rawDate)
    setSelectedWeek(monday)
    onGenerateReport(monday)
  }

  return (
    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white rounded-2xl border border-[#E2E8F0] p-4 shadow-xs">
      {/* Week Selector + Generate Action */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative inline-block min-w-[250px]">
          <label htmlFor="week-select" className="sr-only">
            Select Week
          </label>
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#4F46E5]">
            <Calendar className="w-4 h-4" />
          </div>
          <select
            id="week-select"
            value={selectedWeek}
            onChange={(e) => setSelectedWeek(e.target.value)}
            className="w-full appearance-none bg-slate-50/80 hover:bg-slate-100/80 border border-[#E2E8F0] text-[#0F172A] text-[13px] font-semibold rounded-xl pl-10 pr-10 py-2 focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20 focus:border-[#4F46E5] cursor-pointer transition-all"
          >
            {availableWeeks.map((w) => (
              <option key={w.weekStart} value={w.weekStart} className="text-[#0F172A] py-1">
                {w.label} ({w.sprintName})
              </option>
            ))}
          </select>
          <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-[#64748B]">
            <ChevronDown className="w-4 h-4" />
          </div>
        </div>

        <input
          type="date"
          aria-label="Pick any week date to generate report"
          title="Pick any date to generate that week's report"
          value={customDate}
          onChange={(e) => handleCustomWeekPick(e.target.value)}
          className="h-9 px-2.5 rounded-xl border border-[#E2E8F0] bg-white text-[12px] text-[#0F172A] focus:outline-none focus:border-[#4F46E5]"
        />

        <button
          type="button"
          onClick={() => onGenerateReport(selectedWeek)}
          disabled={isGenerating}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#1F3864] hover:bg-[#162a4d] text-white text-[12.5px] font-semibold transition-colors disabled:opacity-60 cursor-pointer"
        >
          {isGenerating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          <span>{isGenerating ? 'Generating...' : 'Generate Report'}</span>
        </button>
      </div>

      {/* Audience Tabs Toggle */}
      <div className="flex items-center gap-1.5 p-1 bg-slate-100/90 rounded-xl border border-[#E2E8F0] self-start lg:self-auto">
        <button
          type="button"
          onClick={() => setActiveAudience('technical')}
          className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-[12.5px] transition-all cursor-pointer ${
            activeAudience === 'technical'
              ? 'bg-white text-[#0F172A] font-bold shadow-xs border border-[#E2E8F0]/80'
              : 'text-[#64748B] hover:text-[#0F172A] font-medium'
          }`}
        >
          <Code className={`w-3.5 h-3.5 ${activeAudience === 'technical' ? 'text-[#4F46E5]' : 'text-[#64748B]'}`} />
          <span>Technical</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveAudience('stakeholder')}
          className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-[12.5px] transition-all cursor-pointer ${
            activeAudience === 'stakeholder'
              ? 'bg-white text-[#0F172A] font-bold shadow-xs border border-[#E2E8F0]/80'
              : 'text-[#64748B] hover:text-[#0F172A] font-medium'
          }`}
        >
          <Briefcase className={`w-3.5 h-3.5 ${activeAudience === 'stakeholder' ? 'text-[#4F46E5]' : 'text-[#64748B]'}`} />
          <span>Stakeholder</span>
        </button>
      </div>
    </div>
  )
}
