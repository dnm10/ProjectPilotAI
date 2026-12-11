import type { ChatMessage, SourceChip, TeamMember, Ticket } from '@/types'
import { supabase } from '@/lib/supabase/client'
import { API_BASE_URL } from './config'
import {
  fetchDashboardStats,
  fetchRecentActivity,
  fetchTopRisks,
  fetchWorkloadSummary,
  type ActivityItem,
  type DashboardStats,
  type TopRiskItem,
  type WorkloadItem,
} from './dashboard'
import { fetchNotifications, type NotificationItem } from './notifications'
import { fetchSprints, fetchSprintTickets } from './sprints'
import { fetchTeamMembers, fetchTeams, TEAM_ID_STORAGE_KEY } from './team'

interface RawSprint {
  id: string
  team_id?: string | null
  name: string
  status?: string
  start_date?: string
  end_date?: string
  planned_velocity?: number | null
}

export interface ProjectChatContext {
  teamId: string | null
  teamName: string
  githubRepoUrl: string | null
  jiraProjectKey: string | null
  activeSprint: RawSprint | null
  sprintsCount: number
  tickets: Ticket[]
  teamMembers: TeamMember[]
  stats: DashboardStats
  topRisks: TopRiskItem[]
  workload: WorkloadItem[]
  recentActivity: ActivityItem[]
  unreadAlertsCount: number
  recentNotifications: NotificationItem[]
  suggestions: string[]
}

const CHAT_HISTORY_PREFIX = 'projectpilot_chat_history_'

function formatCurrentTime(): string {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getStoredTeamId(): string | null {
  if (typeof window === 'undefined') return null
  return (
    localStorage.getItem(TEAM_ID_STORAGE_KEY) ||
    localStorage.getItem('projectpilot_team_id') ||
    null
  )
}

function getHistoryStorageKey(teamId: string | null): string {
  return `${CHAT_HISTORY_PREFIX}${teamId || 'default'}`
}

export function loadStoredChatHistory(teamId: string | null): ChatMessage[] | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(getHistoryStorageKey(teamId))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as ChatMessage[]) : null
  } catch {
    return null
  }
}

export function saveStoredChatHistory(teamId: string | null, messages: ChatMessage[]): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(getHistoryStorageKey(teamId), JSON.stringify(messages.slice(-40)))
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredChatHistory(teamId: string | null): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(getHistoryStorageKey(teamId))
  } catch {
    // Ignore
  }
}

function buildDynamicSuggestions(ctx: Omit<ProjectChatContext, 'suggestions'>): string[] {
  const sprintLabel = ctx.activeSprint?.name || ctx.stats.sprintName || 'current sprint'
  const firstMember = ctx.teamMembers[0]?.name || ctx.workload[0]?.name

  return [
    ctx.activeSprint
      ? `What is the progress and ticket breakdown for ${sprintLabel}?`
      : `How should we plan our next sprint for ${ctx.teamName}?`,
    `Which tickets have high risk in ${ctx.teamName}?`,
    firstMember
      ? `How is ${firstMember}'s and the team's workload?`
      : `Show team members and capacity for ${ctx.teamName}`,
    'Summarize recent alerts and activity',
  ]
}

/**
 * Fetch live project telemetry across teams, sprints, tickets, dashboard stats,
 * workload, risks, and notifications.
 */
export async function fetchProjectChatContext(): Promise<ProjectChatContext> {
  const storedTeamId = getStoredTeamId()

  const [teamsResult, sprintsResult, statsResult, risksResult, workloadResult, activityResult, notifsResult] =
    await Promise.allSettled([
      fetchTeams(),
      fetchSprints(),
      fetchDashboardStats(),
      fetchTopRisks(),
      fetchWorkloadSummary(),
      fetchRecentActivity(),
      fetchNotifications(),
    ])

  const teams = teamsResult.status === 'fulfilled' ? teamsResult.value : []
  const selectedTeam =
    (storedTeamId ? teams.find((t) => t.id === storedTeamId) : null) || teams[0] || null

  const resolvedTeamId = selectedTeam?.id || storedTeamId || null
  const teamName = selectedTeam?.name || 'ProjectPilot Team'

  const allSprints: RawSprint[] =
    sprintsResult.status === 'fulfilled' && Array.isArray(sprintsResult.value)
      ? sprintsResult.value
      : []

  const teamSprints = resolvedTeamId
    ? allSprints.filter((s) => s.team_id === resolvedTeamId || !s.team_id)
    : allSprints

  const activeSprint =
    teamSprints.find((s) => s.status === 'active') || teamSprints[0] || null

  const [membersResult, ticketsResult] = await Promise.allSettled([
    resolvedTeamId ? fetchTeamMembers(resolvedTeamId) : Promise.resolve([]),
    activeSprint ? fetchSprintTickets(activeSprint.id) : Promise.resolve([]),
  ])

  const teamMembers =
    membersResult.status === 'fulfilled' && Array.isArray(membersResult.value)
      ? membersResult.value
      : []

  const tickets =
    ticketsResult.status === 'fulfilled' && Array.isArray(ticketsResult.value)
      ? ticketsResult.value
      : []

  const stats: DashboardStats =
    statsResult.status === 'fulfilled'
      ? statsResult.value
      : {
          sprintProgress: 0,
          highRiskCount: 0,
          releaseReadinessScore: 0,
          unreadAlertsCount: 0,
          sprintName: activeSprint?.name || 'No Active Sprint',
          sprintDayCount: 'N/A',
        }

  const topRisks = risksResult.status === 'fulfilled' ? risksResult.value : []
  const workload = workloadResult.status === 'fulfilled' ? workloadResult.value : []
  const recentActivity = activityResult.status === 'fulfilled' ? activityResult.value : []
  const notifData =
    notifsResult.status === 'fulfilled'
      ? notifsResult.value
      : { unreadCount: 0, notifications: [] }

  const baseCtx: Omit<ProjectChatContext, 'suggestions'> = {
    teamId: resolvedTeamId,
    teamName,
    githubRepoUrl: selectedTeam?.github_repo_url || null,
    jiraProjectKey: selectedTeam?.jira_project_key || null,
    activeSprint,
    sprintsCount: teamSprints.length,
    tickets,
    teamMembers,
    stats,
    topRisks,
    workload,
    recentActivity,
    unreadAlertsCount: notifData.unreadCount,
    recentNotifications: notifData.notifications.slice(0, 5),
  }

  return {
    ...baseCtx,
    suggestions: buildDynamicSuggestions(baseCtx),
  }
}

export function buildWelcomeMessage(context: ProjectChatContext): ChatMessage {
  const sprintLabel = context.activeSprint?.name || context.stats.sprintName || 'your active sprint'
  const ticketSummary =
    context.tickets.length > 0
      ? `**${context.tickets.length}** ticket(s) in **${sprintLabel}** (${context.stats.sprintProgress}% complete)`
      : `**${sprintLabel}**`

  const memberSummary =
    context.teamMembers.length > 0
      ? ` with **${context.teamMembers.length}** team member(s)`
      : ''

  return {
    id: `welcome-${Date.now()}`,
    sender: 'assistant',
    text: `Hello! I'm your **ProjectPilot AI** assistant for **${context.teamName}**${memberSummary}. I'm synced with ${ticketSummary}, **${context.topRisks.length}** tracked risk signal(s), and **${context.unreadAlertsCount}** unread alert(s). Ask me anything about your sprint, tickets, risks, or workload.`,
    timestamp: formatCurrentTime(),
    source_chips: [
      { id: 'w-board', label: sprintLabel, type: 'ticket', url: '/sprints/board' },
      { id: 'w-risk', label: 'Risk Overview', type: 'report', url: '/risk' },
    ],
  }
}

export async function fetchChatHistory(context?: ProjectChatContext): Promise<ChatMessage[]> {
  const ctx = context || (await fetchProjectChatContext())
  const stored = loadStoredChatHistory(ctx.teamId)
  if (stored) {
    return stored
  }

  const welcome = [buildWelcomeMessage(ctx)]
  saveStoredChatHistory(ctx.teamId, welcome)
  return welcome
}

function buildLocalLiveReply(
  userText: string,
  context: ProjectChatContext
): { text: string; source_chips: SourceChip[] } {
  const lower = userText.toLowerCase()
  const sprintLabel = context.activeSprint?.name || context.stats.sprintName || 'Current Sprint'

  // 1. Check if the user asked about a specific team member by name
  const matchedMember = context.teamMembers.find((m) => {
    const first = m.name.split(' ')[0]?.toLowerCase()
    return (
      m.name.toLowerCase().includes(lower) ||
      lower.includes(m.name.toLowerCase()) ||
      (first && first.length > 2 && lower.includes(first))
    )
  })

  if (matchedMember) {
    const memberTickets = context.tickets.filter(
      (t) =>
        t.assignee.id === matchedMember.id ||
        t.assignee.name.toLowerCase() === matchedMember.name.toLowerCase()
    )
    const workloadEntry = context.workload.find(
      (w) =>
        w.name.toLowerCase() === matchedMember.name.toLowerCase() ||
        w.name.toLowerCase().startsWith(matchedMember.name.split(' ')[0]?.toLowerCase() || '')
    )
    const openTickets = memberTickets.filter((t) => t.status !== 'done')
    const totalPts = openTickets.reduce((sum, t) => sum + (t.story_points || 0), 0)

    const ticketLines =
      memberTickets.length > 0
        ? memberTickets
            .slice(0, 5)
            .map((t) => `• **${t.title}** (${t.status.replace('_', ' ')}, ${t.story_points} pts, ${t.priority})`)
            .join('\n')
        : '• No tickets currently assigned in this sprint.'

    return {
      text: `**${matchedMember.name}** (${matchedMember.role_in_team}) in **${context.teamName}**:\n• **Capacity:** ${workloadEntry ? `${workloadEntry.percentage}%` : `${matchedMember.current_workload_percentage}%`} | **Open Points:** ${totalPts} pts across ${openTickets.length} active ticket(s)\n\n**Assigned Tickets (${sprintLabel}):**\n${ticketLines}`,
      source_chips: [
        { id: 'm-workload', label: 'Workload Overview', type: 'report', url: '/workload' },
        { id: 'm-board', label: sprintLabel, type: 'ticket', url: '/sprints/board' },
      ],
    }
  }

  // 2. Check if the user asked about a specific ticket title
  const matchedTicket = context.tickets.find(
    (t) => t.title.length > 3 && lower.includes(t.title.toLowerCase())
  )
  if (matchedTicket) {
    return {
      text: `**${matchedTicket.title}** (${sprintLabel}):\n• **Status:** ${matchedTicket.status.replace('_', ' ')} | **Priority:** ${matchedTicket.priority}\n• **Story Points:** ${matchedTicket.story_points} | **Assignee:** ${matchedTicket.assignee.name}\n${matchedTicket.description ? `\n${matchedTicket.description}` : ''}`,
      source_chips: [
        { id: 't-board', label: 'Sprint Board', type: 'ticket', url: '/sprints/board' },
        { id: 't-risk', label: 'Risk Overview', type: 'report', url: '/risk' },
      ],
    }
  }

  // 3. Risk / blockers / delays
  if (
    lower.includes('risk') ||
    lower.includes('delay') ||
    lower.includes('blocker') ||
    lower.includes('critical') ||
    lower.includes('high')
  ) {
    const highPriorityTickets = context.tickets.filter(
      (t) => t.status !== 'done' && (t.priority === 'critical' || t.priority === 'high' || !t.assignee.id)
    )

    if (context.topRisks.length === 0 && highPriorityTickets.length === 0) {
      return {
        text: `No high-risk items or unassigned blockers are currently flagged for **${context.teamName}** in **${sprintLabel}**.`,
        source_chips: [
          { id: 'r-risk', label: 'Risk Overview', type: 'report', url: '/risk' },
          { id: 'r-board', label: sprintLabel, type: 'ticket', url: '/sprints/board' },
        ],
      }
    }

    const riskLines =
      context.topRisks.length > 0
        ? context.topRisks
            .slice(0, 4)
            .map((r) => `• **${r.ticketId} — ${r.title}** (**${r.riskScore}%** risk): ${r.reason}`)
            .join('\n')
        : highPriorityTickets
            .slice(0, 4)
            .map(
              (t) =>
                `• **${t.title}** (${t.priority}, ${t.status.replace('_', ' ')}) — Assignee: ${t.assignee.name}`
            )
            .join('\n')

    return {
      text: `Top risk signals for **${context.teamName}** (**${sprintLabel}**):\n${riskLines}\n\nRelease readiness is currently **${context.stats.releaseReadinessScore}/100**.`,
      source_chips: [
        { id: 'r-risk', label: 'Risk Overview', type: 'report', url: '/risk' },
        { id: 'r-sim', label: 'What-If Simulation', type: 'report', url: '/simulation' },
      ],
    }
  }

  // 4. Workload / capacity / burnout / overloaded
  if (
    lower.includes('workload') ||
    lower.includes('overload') ||
    lower.includes('capacity') ||
    lower.includes('burnout') ||
    lower.includes('who')
  ) {
    if (context.workload.length === 0 && context.teamMembers.length === 0) {
      return {
        text: `No workload data is available yet for **${context.teamName}**. Add team members and assign sprint tickets to track capacity.`,
        source_chips: [
          { id: 'w-team', label: 'Manage Team', type: 'report', url: '/team' },
          { id: 'w-plan', label: 'Sprint Planner', type: 'report', url: '/sprints/plan' },
        ],
      }
    }

    const items =
      context.workload.length > 0
        ? [...context.workload].sort((a, b) => b.percentage - a.percentage)
        : context.teamMembers.map((m) => ({
            name: m.name,
            percentage: m.current_workload_percentage,
          }))

    const lines = items.map((w) => `• **${w.name}**: **${w.percentage}%** capacity`).join('\n')
    const top = items[0]
    const low = items[items.length - 1]
    const recommendation =
      items.length > 1 && top.percentage >= 75
        ? `\n\nRecommendation: **${top.name}** (${top.percentage}%) is carrying the heaviest load. Consider shifting tasks to **${low.name}** (${low.percentage}%).`
        : ''

    return {
      text: `Live workload distribution for **${context.teamName}**:\n${lines}${recommendation}`,
      source_chips: [
        { id: 'w-view', label: 'Workload Details', type: 'report', url: '/workload' },
        { id: 'w-team', label: 'Team Roster', type: 'report', url: '/team' },
      ],
    }
  }

  // 5. Team / members / repository
  if (
    lower.includes('team') ||
    lower.includes('member') ||
    lower.includes('developer') ||
    lower.includes('repo') ||
    lower.includes('github') ||
    lower.includes('jira')
  ) {
    const memberList =
      context.teamMembers.length > 0
        ? context.teamMembers.map((m) => `• **${m.name}** — ${m.role_in_team}`).join('\n')
        : '• No members assigned yet.'

    const repoLine = context.githubRepoUrl
      ? `\n• **GitHub Repo:** ${context.githubRepoUrl}`
      : ''
    const jiraLine = context.jiraProjectKey
      ? `\n• **Jira Project:** ${context.jiraProjectKey}`
      : ''

    return {
      text: `**${context.teamName}** Overview (${context.teamMembers.length} member(s)):${repoLine}${jiraLine}\n\n**Members:**\n${memberList}`,
      source_chips: [
        { id: 't-team', label: 'Team Management', type: 'report', url: '/team' },
        { id: 't-int', label: 'Integrations', type: 'report', url: '/settings/integrations' },
      ],
    }
  }

  // 6. Alerts / notifications / activity
  if (
    lower.includes('alert') ||
    lower.includes('notif') ||
    lower.includes('activity') ||
    lower.includes('recent') ||
    lower.includes('update')
  ) {
    const notifLines =
      context.recentNotifications.length > 0
        ? context.recentNotifications
            .slice(0, 4)
            .map((n) => `• ${n.is_read ? '' : '[Unread] '}${n.message}`)
            .join('\n')
        : '• No recent notifications.'

    const activityLines =
      context.recentActivity.length > 0
        ? context.recentActivity
            .slice(0, 3)
            .map((a) => `• ${a.text} (${a.timestamp})`)
            .join('\n')
        : '• No recent activity logged.'

    return {
      text: `**Alerts & Activity for ${context.teamName}** (**${context.unreadAlertsCount}** unread):\n\n**Recent Alerts:**\n${notifLines}\n\n**Activity Feed:**\n${activityLines}`,
      source_chips: [
        { id: 'a-notif', label: 'Notifications Center', type: 'report', url: '/notifications' },
        { id: 'a-dash', label: 'Dashboard', type: 'report', url: '/dashboard' },
      ],
    }
  }

  // 7. Sprint / velocity / progress / tickets / board / default snapshot
  const todoCount = context.tickets.filter((t) => t.status === 'todo').length
  const inProgressCount = context.tickets.filter((t) => t.status === 'in_progress').length
  const inReviewCount = context.tickets.filter((t) => t.status === 'in_review').length
  const doneCount = context.tickets.filter((t) => t.status === 'done').length
  const totalPoints = context.tickets.reduce((sum, t) => sum + (t.story_points || 0), 0)
  const completedPoints = context.tickets
    .filter((t) => t.status === 'done')
    .reduce((sum, t) => sum + (t.story_points || 0), 0)

  const openTicketPreview = context.tickets
    .filter((t) => t.status !== 'done')
    .slice(0, 3)
    .map((t) => `• **${t.title}** (${t.status.replace('_', ' ')}, ${t.story_points} pts — ${t.assignee.name})`)
    .join('\n')

  return {
    text: `**${context.teamName} — ${sprintLabel} Live Status**\n• **Progress:** **${context.stats.sprintProgress}%** (${context.stats.sprintDayCount}) | **Release Readiness:** **${context.stats.releaseReadinessScore}/100**\n• **Story Points:** ${completedPoints}/${totalPoints} pts completed across **${context.tickets.length}** ticket(s)\n• **Board Breakdown:** ${todoCount} To Do · ${inProgressCount} In Progress · ${inReviewCount} In Review · ${doneCount} Done\n• **High-Risk Items:** ${context.stats.highRiskCount} | **Unread Alerts:** ${context.unreadAlertsCount}${openTicketPreview ? `\n\n**Active Tickets:**\n${openTicketPreview}` : ''}`,
    source_chips: [
      { id: 's-board', label: sprintLabel, type: 'ticket', url: '/sprints/board' },
      { id: 's-plan', label: 'Sprint Planner', type: 'report', url: '/sprints/plan' },
      { id: 's-risk', label: 'Risk Overview', type: 'report', url: '/risk' },
    ],
  }
}

export async function sendChatMessage(
  userText: string,
  history: ChatMessage[] = [],
  existingContext?: ProjectChatContext
): Promise<ChatMessage> {
  const context = existingContext || (await fetchProjectChatContext())

  let userId: string | undefined
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    userId = user?.id
  } catch {
    // Optional auth user id
  }

  // Try live backend Groq/RAG chat endpoint first
  try {
    const response = await fetch(`${API_BASE_URL}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: userText,
        team_id: context.teamId,
        user_id: userId,
        history: history.slice(-6).map((m) => ({
          sender: m.sender,
          text: m.text,
        })),
      }),
    })

    if (response.ok) {
      const data = await response.json()
      if (data?.success && typeof data.reply === 'string' && data.reply.trim()) {
        return {
          id: `msg-${Date.now()}`,
          sender: 'assistant',
          text: data.reply.trim(),
          timestamp: formatCurrentTime(),
          source_chips: Array.isArray(data.source_chips) ? data.source_chips : undefined,
        }
      }
    }
  } catch {
    // Backend /api/ai/chat not reachable or not deployed yet; fall back to live-data synthesis
  }

  const localReply = buildLocalLiveReply(userText, context)
  return {
    id: `msg-${Date.now()}`,
    sender: 'assistant',
    text: localReply.text,
    timestamp: formatCurrentTime(),
    source_chips: localReply.source_chips,
  }
}
