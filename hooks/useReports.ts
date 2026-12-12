import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  fetchAvailableWeeks,
  fetchReport,
  generateWeeklyReport,
  type ReportWeekOption,
} from '@/lib/api/reports'
import type { ProjectReport, ReportAudience } from '@/types'

export function useReport(weekStart: string, version?: ReportAudience) {
  return useQuery<ProjectReport>({
    queryKey: ['report', weekStart, version],
    queryFn: () => fetchReport(weekStart),
    enabled: Boolean(weekStart),
    refetchOnMount: 'always',
  })
}

export function useAvailableReportWeeks() {
  return useQuery<ReportWeekOption[]>({
    queryKey: ['report-weeks'],
    queryFn: fetchAvailableWeeks,
    refetchOnMount: 'always',
  })
}

export function useGenerateWeeklyReport() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (weekStart?: string) => generateWeeklyReport(weekStart),
    onSuccess: (report) => {
      queryClient.setQueryData(['report', report.week_start, 'technical'], report)
      queryClient.setQueryData(['report', report.week_start, 'stakeholder'], report)
      queryClient.invalidateQueries({ queryKey: ['report-weeks'] })
      queryClient.invalidateQueries({ queryKey: ['report', report.week_start] })
    },
  })
}
