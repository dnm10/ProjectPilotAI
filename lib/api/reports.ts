import type {
  ProjectReport,
  ReportTaskBreakdown,
  ReportTaskItem,
  Ticket,
} from '@/types'
import { API_BASE_URL } from './config'
import { fetchDashboardStats, fetchTopRisks } from './dashboard'
import { fetchSprints, fetchSprintTickets } from './sprints'
import { fetchTeams, TEAM_ID_STORAGE_KEY } from './team'

export interface ReportWeekOption {
  weekStart: string
  label: string
  sprintName: string
  hasSavedReport?: boolean
}

interface RawSprint {
  id: string
  team_id?: string | null
  name: string
  status?: string
  start_date?: string
  end_date?: string
  created_at?: string
}

const REPORTS_STORAGE_PREFIX = 'projectpilot_weekly_reports_'

export function getMondayDateString(dateInput?: string | Date): string {
  const date = dateInput ? new Date(dateInput) : new Date()
  const validDate = Number.isNaN(date.getTime()) ? new Date() : date
  const day = validDate.getDay()
  const diff = day === 0 ? -6 : 1 - day
  const monday = new Date(validDate)
  monday.setDate(validDate.getDate() + diff)
  const y = monday.getFullYear()
  const m = String(monday.getMonth() + 1).padStart(2, '0')
  const d = String(monday.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getSundayDateString(weekStart: string): string {
  const start = new Date(`${weekStart}T00:00:00`)
  if (Number.isNaN(start.getTime())) return weekStart
  const sunday = new Date(start)
  sunday.setDate(start.getDate() + 6)
  const y = sunday.getFullYear()
  const m = String(sunday.getMonth() + 1).padStart(2, '0')
  const d = String(sunday.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function formatWeekLabel(weekStart: string): string {
  const date = new Date(`${weekStart}T00:00:00`)
  if (Number.isNaN(date.getTime())) return `Week of ${weekStart}`
  const formatted = date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  return `Week of ${formatted}`
}

function getStoredTeamId(): string | null {
  if (typeof window === 'undefined') return null
  return (
    localStorage.getItem(TEAM_ID_STORAGE_KEY) ||
    localStorage.getItem('projectpilot_team_id') ||
    null
  )
}

async function resolveTeamContext(): Promise<{ teamId: string | null; teamName: string }> {
  const storedId = getStoredTeamId()
  try {
    const teams = await fetchTeams()
    const match = (storedId ? teams.find((t) => t.id === storedId) : null) || teams[0] || null
    return {
      teamId: match?.id || storedId || null,
      teamName: match?.name || 'ProjectPilot Team',
    }
  } catch {
    return {
      teamId: storedId,
      teamName: 'ProjectPilot Team',
    }
  }
}

function loadStoredReports(teamId: string | null): Record<string, ProjectReport> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = localStorage.getItem(`${REPORTS_STORAGE_PREFIX}${teamId || 'default'}`)
    return raw ? (JSON.parse(raw) as Record<string, ProjectReport>) : {}
  } catch {
    return {}
  }
}

function saveStoredReport(teamId: string | null, report: ProjectReport): void {
  if (typeof window === 'undefined') return
  try {
    const existing = loadStoredReports(teamId)
    existing[report.week_start] = report
    localStorage.setItem(`${REPORTS_STORAGE_PREFIX}${teamId || 'default'}`, JSON.stringify(existing))
  } catch {
    // Ignore storage quota errors
  }
}

function buildTaskBreakdown(
  tickets: Ticket[],
  sprintName: string
): ReportTaskBreakdown {
  const mapItem = (t: Ticket): ReportTaskItem => ({
    id: t.id,
    title: t.title,
    status: t.status,
    priority: t.priority || 'medium',
    story_points: Number(t.story_points) || 0,
    assignee: t.assignee?.name || 'Unassigned',
    sprint_name: t.sprint_name || sprintName,
  })

  const mapped = tickets.map(mapItem)
  const completed = mapped.filter((t) => t.status === 'done')
  const inProgress = mapped.filter(
    (t) => t.status === 'in_progress' || t.status === 'in_review'
  )
  const toBeDone = mapped.filter((t) => t.status === 'todo')

  const totalPoints = mapped.reduce((sum, t) => sum + t.story_points, 0)
  const completedPoints = completed.reduce((sum, t) => sum + t.story_points, 0)

  return {
    total_assigned: mapped.length,
    completed,
    in_progress: inProgress,
    to_be_done: toBeDone,
    total_points: totalPoints,
    completed_points: completedPoints,
  }
}

function synthesizeReportTexts(params: {
  teamName: string
  weekStart: string
  weekEnd: string
  sprintName: string
  breakdown: ReportTaskBreakdown
  completionPct: number
  onTimeProb: number
  highRiskCount: number
  topRiskTitles: string[]
}): { technical_version_text: string; stakeholder_version_text: string } {
  const {
    teamName,
    weekStart,
    weekEnd,
    sprintName,
    breakdown,
    completionPct,
    onTimeProb,
    highRiskCount,
    topRiskTitles,
  } = params

  const formatList = (items: ReportTaskItem[], emptyMessage: string) =>
    items.length > 0
      ? items
          .map(
            (t) =>
              `• ${t.title} (${t.story_points} pts — ${t.assignee}, ${t.priority} priority)`
          )
          .join('\n')
      : `• ${emptyMessage}`

  const technical_version_text = `### 1. Weekly Task Summary (${weekStart} to ${weekEnd})
• Team: ${teamName} | Sprint: ${sprintName}
• Total Tasks Assigned: ${breakdown.total_assigned} (${breakdown.total_points} story points)
• Completed (Done): ${breakdown.completed.length} task(s) (${breakdown.completed_points} pts — ${completionPct}% velocity completion)
• In Progress / In Review: ${breakdown.in_progress.length} task(s)
• To Be Done (Remaining): ${breakdown.to_be_done.length} task(s)

### 2. Completed Tasks
${formatList(breakdown.completed, 'No tasks completed in this week yet.')}

### 3. In Progress & In Review
${formatList(breakdown.in_progress, 'No tasks currently in progress or review.')}

### 4. Tasks To Be Done
${formatList(breakdown.to_be_done, 'No remaining To Do tasks for this week.')}

### 5. Risk & Engineering Focus
${highRiskCount > 0 ? `• ${highRiskCount} high-priority/risk item(s) flagged${topRiskTitles.length ? `: ${topRiskTitles.join(', ')}` : ''}.` : '• No critical delivery blockers flagged.'}`

  const stakeholder_version_text = `### 1. Weekly Progress Overview — ${teamName}
For the week of ${weekStart} to ${weekEnd} (${sprintName}), the team managed ${breakdown.total_assigned} assigned deliverable(s) totaling ${breakdown.total_points} story points. Completion stands at ${completionPct}% (${breakdown.completed.length} completed, ${breakdown.in_progress.length} in progress, and ${breakdown.to_be_done.length} remaining to be done).

### 2. Completed Deliverables
${formatList(breakdown.completed, 'Deliverables are currently in active development with completions pending.')}

### 3. Remaining Work (To Be Done)
${formatList([...breakdown.in_progress, ...breakdown.to_be_done], 'All scheduled deliverables for this period have been completed.')}

### 4. Delivery Forecast
• Estimated On-Time Delivery Confidence: ${onTimeProb}%
• Flagged Risk Items: ${highRiskCount}`

  return { technical_version_text, stakeholder_version_text }
}

async function selectRelevantSprintAndTickets(
  weekStart: string,
  teamId: string | null
): Promise<{ sprintName: string; tickets: Ticket[] }> {
  const weekEnd = getSundayDateString(weekStart)
  const allSprints: RawSprint[] = (await fetchSprints().catch(() => [])) || []
  const teamSprints = teamId
    ? allSprints.filter((s) => s.team_id === teamId || !s.team_id)
    : allSprints

  const candidateSprints = teamSprints.length > 0 ? teamSprints : allSprints
  if (candidateSprints.length === 0) {
    return { sprintName: 'No Active Sprint', tickets: [] }
  }

  // Prefer sprints overlapping the requested week
  const overlapping = candidateSprints.filter((s) => {
    if (s.start_date && s.end_date) {
      return s.start_date <= weekEnd && s.end_date >= weekStart
    }
    if (s.created_at) {
      return getMondayDateString(s.created_at) === weekStart
    }
    return false
  })

  const targetSprints =
    overlapping.length > 0
      ? overlapping
      : [candidateSprints.find((s) => s.status === 'active') || candidateSprints[0]]

  const ticketResults = await Promise.allSettled(
    targetSprints.map((sprint) => fetchSprintTickets(sprint.id))
  )

  const combinedTickets: Ticket[] = []
  ticketResults.forEach((res, idx) => {
    if (res.status === 'fulfilled' && Array.isArray(res.value)) {
      const sName = targetSprints[idx]?.name || 'Sprint'
      res.value.forEach((t) => {
        combinedTickets.push({ ...t, sprint_name: sName })
      })
    }
  })

  const sprintLabel = targetSprints.map((s) => s.name).join(', ')
  return { sprintName: sprintLabel, tickets: combinedTickets }
}

export async function fetchAvailableWeeks(): Promise<ReportWeekOption[]> {
  const { teamId } = await resolveTeamContext()
  const currentWeek = getMondayDateString()
  const stored = loadStoredReports(teamId)

  const weekMap = new Map<string, ReportWeekOption>()

  // Always include the current week
  weekMap.set(currentWeek, {
    weekStart: currentWeek,
    label: formatWeekLabel(currentWeek),
    sprintName: 'Current Week',
    hasSavedReport: Boolean(stored[currentWeek]),
  })

  // Include weeks from stored reports
  Object.values(stored).forEach((rep) => {
    weekMap.set(rep.week_start, {
      weekStart: rep.week_start,
      label: rep.label || formatWeekLabel(rep.week_start),
      sprintName: rep.sprint_name || 'Weekly Report',
      hasSavedReport: true,
    })
  })

  // Include weeks from live backend reports if available
  try {
    const query = teamId ? `?team_id=${encodeURIComponent(teamId)}` : ''
    const res = await fetch(`${API_BASE_URL}/api/reports/weeks${query}`)
    if (res.ok) {
      const data = await res.json()
      if (data?.success && Array.isArray(data.weeks)) {
        data.weeks.forEach((w: ReportWeekOption) => {
          if (w.weekStart) {
            weekMap.set(w.weekStart, {
              weekStart: w.weekStart,
              label: w.label || formatWeekLabel(w.weekStart),
              sprintName: w.sprintName || 'Weekly Report',
              hasSavedReport: true,
            })
          }
        })
      }
    }
  } catch {
    // Backend optional
  }

  // Include weeks derived from live sprints
  try {
    const allSprints: RawSprint[] = (await fetchSprints()) || []
    const teamSprints = teamId
      ? allSprints.filter((s) => s.team_id === teamId || !s.team_id)
      : allSprints
    const sprintsToUse = teamSprints.length > 0 ? teamSprints : allSprints

    sprintsToUse.forEach((sprint) => {
      const rawDate = sprint.start_date || sprint.created_at
      if (!rawDate) return
      const weekMonday = getMondayDateString(rawDate)
      const existing = weekMap.get(weekMonday)
      weekMap.set(weekMonday, {
        weekStart: weekMonday,
        label: formatWeekLabel(weekMonday),
        sprintName: sprint.name,
        hasSavedReport: existing?.hasSavedReport || Boolean(stored[weekMonday]),
      })
    })
  } catch {
    // Graceful fallback
  }

  return Array.from(weekMap.values()).sort((a, b) =>
    b.weekStart.localeCompare(a.weekStart)
  )
}

export async function generateWeeklyReport(
  weekStartInput?: string
): Promise<ProjectReport> {
  const weekStart = getMondayDateString(weekStartInput)
  const weekEnd = getSundayDateString(weekStart)
  const { teamId, teamName } = await resolveTeamContext()

  const [{ sprintName, tickets }, statsResult, risksResult] = await Promise.all([
    selectRelevantSprintAndTickets(weekStart, teamId),
    fetchDashboardStats().catch(() => null),
    fetchTopRisks().catch(() => []),
  ])

  const breakdown = buildTaskBreakdown(tickets, sprintName)
  const completionPct =
    breakdown.total_points > 0
      ? Math.round((breakdown.completed_points / breakdown.total_points) * 100)
      : breakdown.total_assigned > 0
        ? Math.round((breakdown.completed.length / breakdown.total_assigned) * 100)
        : statsResult?.sprintProgress ?? 0

  const highRiskCount =
    tickets.filter(
      (t) =>
        t.status !== 'done' &&
        (t.priority === 'critical' || t.priority === 'high' || !t.assignee?.id)
    ).length || (Array.isArray(risksResult) ? risksResult.length : 0)

  const onTimeProb = Math.max(
    30,
    Math.min(96, Math.round(58 + completionPct * 0.35 - highRiskCount * 3))
  )

  const topRiskTitles = (Array.isArray(risksResult) ? risksResult : [])
    .slice(0, 3)
    .map((r) => r.title)

  const localTexts = synthesizeReportTexts({
    teamName,
    weekStart,
    weekEnd,
    sprintName,
    breakdown,
    completionPct,
    onTimeProb,
    highRiskCount,
    topRiskTitles,
  })

  // Persist to backend if /api/reports/generate is deployed
  let technicalText = localTexts.technical_version_text
  let stakeholderText = localTexts.stakeholder_version_text

  try {
    const res = await fetch(`${API_BASE_URL}/api/reports/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        team_id: teamId,
        week_start: weekStart,
      }),
    })
    if (res.ok) {
      const data = await res.json()
      if (data?.success && data.report) {
        technicalText = data.report.technical_version_text || technicalText
        stakeholderText = data.report.stakeholder_version_text || stakeholderText
      }
    }
  } catch {
    // Local live report still succeeds
  }

  const report: ProjectReport = {
    week_start: weekStart,
    label: formatWeekLabel(weekStart),
    title: `${teamName} — Weekly Sprint & Task Report`,
    sprint_name: sprintName,
    team_name: teamName,
    generated_at: new Date().toISOString(),
    technical_version_text: technicalText,
    stakeholder_version_text: stakeholderText,
    key_metrics: {
      velocity_completion: completionPct,
      on_time_probability: onTimeProb,
      high_risk_tickets_count: highRiskCount,
      prs_merged_count: breakdown.completed.length,
    },
    task_breakdown: breakdown,
  }

  saveStoredReport(teamId, report)
  return report
}

export async function fetchReport(weekStart: string): Promise<ProjectReport> {
  const normalizedWeek = getMondayDateString(weekStart)
  const { teamId } = await resolveTeamContext()
  const currentWeek = getMondayDateString()

  // For the current week, always synthesize fresh from live tasks so changes appear immediately
  if (normalizedWeek === currentWeek) {
    return generateWeeklyReport(normalizedWeek)
  }

  const stored = loadStoredReports(teamId)
  if (stored[normalizedWeek]) {
    return stored[normalizedWeek]
  }

  // Try backend stored report for historical weeks
  try {
    const query = new URLSearchParams({ week_start: normalizedWeek })
    if (teamId) query.set('team_id', teamId)
    const res = await fetch(`${API_BASE_URL}/api/reports/latest?${query.toString()}`)
    if (res.ok) {
      const data = await res.json()
      if (data?.success && data.report && data.report.week_start === normalizedWeek) {
        return {
          ...data.report,
          label: formatWeekLabel(normalizedWeek),
          title: 'Weekly Sprint & Task Report',
        }
      }
    }
  } catch {
    // Fall back to generating from sprint data
  }

  return generateWeeklyReport(normalizedWeek)
}
