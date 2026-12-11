import type {
  BurnoutSignal,
  CommitActivity,
  DeveloperWorkload,
  PRTurnaround,
  Ticket,
} from '@/types'
import { supabase } from '@/lib/supabase/client'
import { API_BASE_URL } from './config'
import { fetchSprints, fetchSprintTickets } from './sprints'
import { fetchTeamMembers, fetchTeams, TEAM_ID_STORAGE_KEY } from './team'

const TARGET_SPRINT_CAPACITY_POINTS = 12

interface RawSprint {
  id: string
  team_id?: string | null
  name: string
  status?: string
}

function getInitials(name: string): string {
  const cleaned = name.trim()
  if (!cleaned) return 'DV'
  const parts = cleaned.split(/\s+/)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }
  return cleaned.slice(0, 2).toUpperCase()
}

function getRelativeTime(isoDateStr?: string | null): string {
  if (!isoDateStr) return 'Recently'
  const diffMs = Date.now() - new Date(isoDateStr).getTime()
  const diffMin = Math.floor(diffMs / 60000)
  const diffHrs = Math.floor(diffMs / 3600000)
  const diffDays = Math.floor(diffMs / 86400000)

  if (diffMin < 1) return 'Just now'
  if (diffMin < 60) return `${diffMin} min ago`
  if (diffHrs < 24) return `${diffHrs} hr ago`
  if (diffDays === 1) return 'Yesterday'
  return `${diffDays} days ago`
}

function getStoredTeamId(): string | null {
  if (typeof window === 'undefined') return null
  return (
    localStorage.getItem(TEAM_ID_STORAGE_KEY) ||
    localStorage.getItem('projectpilot_team_id') ||
    null
  )
}

async function resolveActiveTeamId(explicitTeamId?: string): Promise<string | null> {
  if (explicitTeamId) return explicitTeamId
  const stored = getStoredTeamId()
  if (stored) return stored

  try {
    const teams = await fetchTeams()
    return teams[0]?.id || null
  } catch {
    return null
  }
}

async function gatherLiveWorkloadSnapshot(teamId?: string): Promise<{
  teamId: string | null
  workload: DeveloperWorkload[]
  openTickets: Ticket[]
}> {
  const resolvedTeamId = await resolveActiveTeamId(teamId)

  const [membersResult, sprintsResult] = await Promise.allSettled([
    resolvedTeamId ? fetchTeamMembers(resolvedTeamId) : Promise.resolve([]),
    fetchSprints(),
  ])

  const teamMembers =
    membersResult.status === 'fulfilled' && Array.isArray(membersResult.value)
      ? membersResult.value
      : []

  const allSprints: RawSprint[] =
    sprintsResult.status === 'fulfilled' && Array.isArray(sprintsResult.value)
      ? sprintsResult.value
      : []

  const teamSprints = resolvedTeamId
    ? allSprints.filter((s) => s.team_id === resolvedTeamId || !s.team_id)
    : allSprints

  const relevantSprints =
    teamSprints.length > 0 ? teamSprints : allSprints

  const ticketResults = await Promise.allSettled(
    relevantSprints.map((sprint) => fetchSprintTickets(sprint.id))
  )

  const allTickets: Ticket[] = []
  ticketResults.forEach((res, idx) => {
    if (res.status === 'fulfilled' && Array.isArray(res.value)) {
      const sprintName = relevantSprints[idx]?.name
      res.value.forEach((ticket) => {
        allTickets.push({
          ...ticket,
          sprint_name: sprintName,
        })
      })
    }
  })

  const openTickets = allTickets.filter((t) => t.status !== 'done')

  const devMap = new Map<string, DeveloperWorkload>()

  teamMembers.forEach((member) => {
    devMap.set(member.id, {
      id: member.id,
      name: member.name,
      role: member.role_in_team || 'Member',
      email: member.email || '',
      initials: member.initials || getInitials(member.name),
      workload_percentage: 0,
      story_points: 0,
      assigned_tickets_count: 0,
      is_overloaded: false,
    })
  })

  openTickets.forEach((ticket) => {
    const assigneeId = ticket.assignee?.id
    const assigneeName = ticket.assignee?.name
    if (!assigneeId && (!assigneeName || assigneeName === 'Unassigned')) {
      return
    }

    const key = assigneeId || `name:${assigneeName}`
    let existing = devMap.get(key)

    if (!existing && assigneeName) {
      const membersList = Array.from(devMap.values())
      for (const dev of membersList) {
        if (dev.name.toLowerCase() === assigneeName.toLowerCase()) {
          existing = dev
          break
        }
      }
    }

    if (!existing) {
      existing = {
        id: key,
        name: assigneeName || 'Assigned Developer',
        role: 'Member',
        email: '',
        initials: ticket.assignee?.initials || getInitials(assigneeName || 'DV'),
        workload_percentage: 0,
        story_points: 0,
        assigned_tickets_count: 0,
        is_overloaded: false,
      }
      devMap.set(key, existing)
    }

    existing.story_points += Number(ticket.story_points) || 0
    existing.assigned_tickets_count += 1
  })

  const workload = Array.from(devMap.values())
    .map((dev) => {
      const effectivePoints =
        dev.story_points === 0 && dev.assigned_tickets_count === 0
          ? 0
          : dev.story_points || dev.assigned_tickets_count * 2
      const percentage =
        effectivePoints === 0
          ? 0
          : Math.min(100, Math.round((effectivePoints / TARGET_SPRINT_CAPACITY_POINTS) * 100))

      return {
        ...dev,
        workload_percentage: percentage,
        is_overloaded: percentage > 80,
      }
    })
    .sort((a, b) => b.workload_percentage - a.workload_percentage)

  return {
    teamId: resolvedTeamId,
    workload,
    openTickets,
  }
}

export async function fetchTeamWorkload(teamId?: string): Promise<DeveloperWorkload[]> {
  const resolvedTeamId = await resolveActiveTeamId(teamId)

  // Try dedicated backend endpoint if deployed
  try {
    const url = resolvedTeamId
      ? `${API_BASE_URL}/api/workload?team_id=${encodeURIComponent(resolvedTeamId)}`
      : `${API_BASE_URL}/api/workload`
    const res = await fetch(url)
    if (res.ok) {
      const data = await res.json()
      if (data?.success && Array.isArray(data.workload)) {
        return data.workload
      }
    }
  } catch {
    // Fall back to live sprint/ticket aggregation
  }

  const snapshot = await gatherLiveWorkloadSnapshot(resolvedTeamId || undefined)
  return snapshot.workload
}

export interface DeveloperDrilldownResponse {
  workload: DeveloperWorkload
  commits: CommitActivity[]
  prTurnaround: PRTurnaround
  assignedTickets?: Ticket[]
}

export async function fetchDeveloperDrilldown(
  developerId: string,
  teamId?: string
): Promise<DeveloperDrilldownResponse> {
  const snapshot = await gatherLiveWorkloadSnapshot(teamId)
  const localDev =
    snapshot.workload.find((d) => d.id === developerId) || {
      id: developerId,
      name: 'Developer',
      role: 'Member',
      email: '',
      initials: 'DV',
      workload_percentage: 0,
      story_points: 0,
      assigned_tickets_count: 0,
      is_overloaded: false,
    }

  const assignedTickets = snapshot.openTickets.filter(
    (t) =>
      t.assignee?.id === developerId ||
      (localDev.name && t.assignee?.name?.toLowerCase() === localDev.name.toLowerCase())
  )

  // Try dedicated backend drilldown endpoint if deployed
  try {
    const query = snapshot.teamId ? `?team_id=${encodeURIComponent(snapshot.teamId)}` : ''
    const res = await fetch(
      `${API_BASE_URL}/api/workload/developer/${encodeURIComponent(developerId)}${query}`
    )
    if (res.ok) {
      const data = await res.json()
      if (data?.success && data.workload) {
        return {
          workload: data.workload,
          commits: Array.isArray(data.commits) ? data.commits : [],
          prTurnaround: data.prTurnaround || {
            avg_review_hours: 0,
            prs_reviewed_count: 0,
            avg_time_to_merge_hours: 0,
            turnaround_rating: 'fast',
          },
          assignedTickets,
        }
      }
    }
  } catch {
    // Fall back to direct Supabase / live data query
  }

  let commits: CommitActivity[] = []
  let prTurnaround: PRTurnaround = {
    avg_review_hours: 0,
    prs_reviewed_count: 0,
    avg_time_to_merge_hours: 0,
    turnaround_rating: 'fast',
  }

  try {
    const [{ data: commitsData }, { data: prsData }] = await Promise.all([
      supabase
        .from('commits')
        .select('*')
        .eq('author_id', developerId)
        .order('committed_at', { ascending: false })
        .limit(10),
      supabase
        .from('pull_requests')
        .select('*')
        .eq('author_id', developerId)
        .order('created_at', { ascending: false })
        .limit(20),
    ])

    if (Array.isArray(commitsData)) {
      commits = commitsData.map((c: Record<string, unknown>) => ({
        id: String(c.id || ''),
        hash: String(c.sha || '').slice(0, 7) || 'commit',
        message: String(c.message || 'Commit pushed'),
        timestamp: getRelativeTime(String(c.committed_at || c.created_at || '')),
        branch: 'main',
        lines_added: Number(c.lines_added) || 0,
        lines_deleted: Number(c.lines_removed) || 0,
      }))
    }

    if (Array.isArray(prsData) && prsData.length > 0) {
      const merged = prsData.filter((p) => p.opened_at && p.merged_at)
      const avgMerge =
        merged.length > 0
          ? Number(
              (
                merged.reduce(
                  (sum, p) =>
                    sum +
                    Math.max(
                      0.5,
                      (new Date(String(p.merged_at)).getTime() -
                        new Date(String(p.opened_at)).getTime()) /
                        3600000
                    ),
                  0
                ) / merged.length
              ).toFixed(1)
            )
          : 0

      const reviews = prsData.reduce((sum, p) => sum + (Number(p.review_count) || 0), 0)
      const avgReview = Number(Math.max(1.5, avgMerge / 4 || 4).toFixed(1))

      prTurnaround = {
        avg_review_hours: avgReview,
        prs_reviewed_count: reviews || prsData.length,
        avg_time_to_merge_hours: avgMerge,
        turnaround_rating: avgReview > 8 ? 'slow' : avgReview > 4 ? 'moderate' : 'fast',
      }
    }
  } catch {
    // Graceful empty telemetry fallback
  }

  return {
    workload: localDev,
    commits,
    prTurnaround,
    assignedTickets,
  }
}

export async function fetchBurnoutSignals(teamId?: string): Promise<BurnoutSignal[]> {
  const resolvedTeamId = await resolveActiveTeamId(teamId)

  // Try dedicated backend burnout endpoint if deployed
  try {
    const url = resolvedTeamId
      ? `${API_BASE_URL}/api/workload/burnout?team_id=${encodeURIComponent(resolvedTeamId)}`
      : `${API_BASE_URL}/api/workload/burnout`
    const res = await fetch(url)
    if (res.ok) {
      const data = await res.json()
      if (data?.success && Array.isArray(data.signals)) {
        return data.signals
      }
    }
  } catch {
    // Fall back to live sprint/ticket evaluation
  }

  const snapshot = await gatherLiveWorkloadSnapshot(resolvedTeamId || undefined)
  if (snapshot.workload.length === 0) return []

  const sortedAsc = [...snapshot.workload].sort(
    (a, b) => a.workload_percentage - b.workload_percentage
  )
  const leastLoaded = sortedAsc[0]

  const signals: BurnoutSignal[] = []

  snapshot.workload.forEach((dev) => {
    const devTickets = snapshot.openTickets.filter(
      (t) =>
        t.assignee?.id === dev.id ||
        t.assignee?.name?.toLowerCase() === dev.name.toLowerCase()
    )
    const highPriorityCount = devTickets.filter(
      (t) => t.priority === 'critical' || t.priority === 'high'
    ).length

    if (dev.workload_percentage < 70 && dev.assigned_tickets_count < 3 && highPriorityCount === 0) {
      return
    }

    const reasons: Array<{ reason: string; contribution: number }> = []
    if (dev.workload_percentage >= 70) {
      reasons.push({
        reason: `Sprint capacity allocation at ${dev.workload_percentage}% (${dev.story_points} story points)`,
        contribution: Math.min(45, Math.round(dev.workload_percentage * 0.45)),
      })
    }
    if (dev.assigned_tickets_count >= 2) {
      reasons.push({
        reason: `Handling ${dev.assigned_tickets_count} concurrent active tickets`,
        contribution: Math.min(35, dev.assigned_tickets_count * 9),
      })
    }
    if (highPriorityCount > 0) {
      reasons.push({
        reason: `${highPriorityCount} high/critical priority deliverable(s) assigned`,
        contribution: Math.min(30, highPriorityCount * 14),
      })
    }

    const burnoutScore = Math.min(
      95,
      Math.max(
        dev.workload_percentage,
        reasons.reduce((sum, r) => sum + r.contribution, 0)
      )
    )

    const riskLevel: 'high' | 'medium' | 'low' =
      burnoutScore >= 75 ? 'high' : burnoutScore >= 50 ? 'medium' : 'low'

    const rebalanceNote =
      leastLoaded && leastLoaded.id !== dev.id
        ? `Consider rebalancing tasks to ${leastLoaded.name} (${leastLoaded.workload_percentage}% capacity).`
        : 'Consider splitting or deferring lower-priority tasks to keep capacity sustainable.'

    signals.push({
      id: `burnout-${dev.id}`,
      developer_id: dev.id,
      developer_name: dev.name,
      initials: dev.initials,
      role: dev.role,
      burnout_score: burnoutScore,
      risk_level: riskLevel,
      reasons,
      last_evaluated: 'Updated from live sprint tasks',
      burnout_notes: `${dev.name} currently holds ${dev.story_points} open story points across ${dev.assigned_tickets_count} ticket(s). ${rebalanceNote}`,
    })
  })

  return signals.sort((a, b) => b.burnout_score - a.burnout_score)
}
