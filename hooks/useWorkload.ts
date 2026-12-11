import { useQuery } from '@tanstack/react-query'
import {
  fetchTeamWorkload,
  fetchDeveloperDrilldown,
  fetchBurnoutSignals,
} from '@/lib/api/workload'
import { useCurrentUserRole } from '@/hooks/useTeamMembers'

export function useWorkload(teamId?: string) {
  return useQuery({
    queryKey: ['workload', teamId || 'active'],
    queryFn: () => fetchTeamWorkload(teamId),
    refetchOnMount: 'always',
  })
}

export function useDeveloperDrilldown(developerId: string | null, teamId?: string) {
  return useQuery({
    queryKey: ['developer-drilldown', developerId, teamId || 'active'],
    queryFn: () => fetchDeveloperDrilldown(developerId as string, teamId),
    enabled: Boolean(developerId),
  })
}

export function useBurnoutSignals(teamId?: string) {
  const { isLead } = useCurrentUserRole()

  return useQuery({
    queryKey: ['burnout-signals', teamId || 'active'],
    queryFn: () => fetchBurnoutSignals(teamId),
    enabled: isLead,
    refetchOnMount: 'always',
  })
}
