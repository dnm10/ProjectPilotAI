import { useQuery } from '@tanstack/react-query'
import { fetchAllRiskScores } from '@/lib/api/risk'
import { TEAM_ID_STORAGE_KEY } from '@/lib/api/team'

export function useAllRiskScores(filterType: string) {
  const teamId =
    typeof window !== 'undefined'
      ? localStorage.getItem(TEAM_ID_STORAGE_KEY)
      : null

  return useQuery({
    queryKey: ['riskScores', filterType, teamId],
    queryFn: () => fetchAllRiskScores(filterType, teamId),
  })
}
