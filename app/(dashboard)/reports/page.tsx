'use client'

import React, { useEffect } from 'react'
import { useReportStore } from '@/store/useReportStore'
import {
  useAvailableReportWeeks,
  useGenerateWeeklyReport,
  useReport,
} from '@/hooks/useReports'
import ReportControls from '@/components/features/reports/ReportControls'
import ReportCard from '@/components/features/reports/ReportCard'
import ReportsSkeleton from '@/components/features/reports/ReportsSkeleton'
import EmptyState from '@/components/ui/EmptyState'
import { toast } from '@/lib/toast'
import { FileText, Calendar } from 'lucide-react'

export default function ReportsPage() {
  const { selectedWeek, activeAudience, setSelectedWeek } = useReportStore()

  const { data: availableWeeks = [], isLoading: isWeeksLoading } = useAvailableReportWeeks()
  const { data: report, isLoading: isReportLoading, error } = useReport(selectedWeek, activeAudience)
  const generateReportMutation = useGenerateWeeklyReport()

  useEffect(() => {
    if (availableWeeks.length > 0 && !availableWeeks.some((w) => w.weekStart === selectedWeek)) {
      setSelectedWeek(availableWeeks[0].weekStart)
    }
  }, [availableWeeks, selectedWeek, setSelectedWeek])

  const handleGenerateReport = async (weekStart: string) => {
    try {
      await generateReportMutation.mutateAsync(weekStart)
      toast.success(`Weekly report generated for ${weekStart}`, 'Report Updated')
    } catch {
      toast.error('Failed to generate weekly report', 'Error')
    }
  }

  const isLoading = isWeeksLoading || isReportLoading

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Page Header */}
      <div>
        <h1 className="text-[24px] font-bold text-[#0F172A] tracking-tight flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-indigo-50 text-[#1F3864] flex items-center justify-center border border-indigo-100">
            <FileText className="w-4 h-4" />
          </div>
          <span>Weekly Reports</span>
        </h1>
        <p className="text-[13px] text-[#64748B] mt-0.5">
          Generate and download weekly sprint reports tracking assigned, completed, and remaining tasks.
        </p>
      </div>

      {isLoading ? (
        <ReportsSkeleton />
      ) : (
        <>
          <ReportControls
            availableWeeks={availableWeeks}
            isGenerating={generateReportMutation.isPending}
            onGenerateReport={handleGenerateReport}
          />

          {error || !report ? (
            <EmptyState
              icon={FileText}
              title="No report generated for this week"
              description={`Generate a weekly report for ${selectedWeek} to track assigned, completed, and pending tasks.`}
              actionLabel="Generate Report"
              onAction={() => handleGenerateReport(selectedWeek)}
              actionIcon={Calendar}
            />
          ) : (
            <ReportCard report={report} activeAudience={activeAudience} />
          )}
        </>
      )}
    </div>
  )
}
