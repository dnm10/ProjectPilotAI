import type { LinkedPR, ShapExplanation, ShapReason, Ticket, TicketStatus } from '@/types'
import { API_BASE_URL } from './config'
import { fetchSprints, fetchSprintTickets } from './sprints'

export interface SprintSummary {
  id: string
  name: string
  status?: string
  start_date?: string
  end_date?: string
  team_id?: string | null
}

export interface SprintTicketsGroup {
  sprint: SprintSummary
  tickets: Ticket[]
}

export function formatShortTicketKey(id: string): string {
  if (!id) return 'TICK'
  if (id.toUpperCase().startsWith('TICKET-') || id.toUpperCase().startsWith('TICK-')) {
    return id.toUpperCase()
  }
  return `TICK-${id.slice(0, 4).toUpperCase()}`
}

function buildDynamicRiskInfo(ticket: {
  status: TicketStatus
  priority: 'low' | 'medium' | 'high' | 'critical'
  story_points: number
  assignee_id?: string | null
  assignee_name?: string
}): { risk_score: number; shap_explanation: ShapExplanation } {
  if (ticket.status === 'done') {
    return {
      risk_score: 5,
      shap_explanation: {
        overall_score: 5,
        risk_type: 'delay',
        reasons: [{ reason: 'Ticket is completed and marked Done', contribution: 5 }],
      },
    }
  }

  let score = 25
  const reasons: ShapReason[] = []

  if (ticket.priority === 'critical') {
    score = 85
    reasons.push({ reason: 'Marked as critical priority deliverable', contribution: 40 })
  } else if (ticket.priority === 'high') {
    score = 72
    reasons.push({ reason: 'Marked as high priority deliverable', contribution: 30 })
  } else if (ticket.priority === 'medium') {
    score = 48
    reasons.push({ reason: 'Standard medium priority sprint item', contribution: 20 })
  } else {
    reasons.push({ reason: 'Low priority item', contribution: 10 })
  }

  if (!ticket.assignee_id && (!ticket.assignee_name || ticket.assignee_name === 'Unassigned')) {
    score = Math.min(95, score + 12)
    reasons.push({ reason: 'No developer assigned yet', contribution: 22 })
  }

  if (ticket.story_points >= 8) {
    score = Math.min(95, score + 6)
    reasons.push({ reason: `Large scope (${ticket.story_points} story points)`, contribution: 16 })
  }

  if (ticket.status === 'in_progress') {
    score = Math.min(96, score + 6)
    reasons.push({ reason: 'Currently active in progress', contribution: 12 })
  } else if (ticket.status === 'in_review') {
    reasons.push({ reason: 'Pending code review sign-off', contribution: 10 })
  }

  return {
    risk_score: score,
    shap_explanation: {
      overall_score: score,
      risk_type: ticket.priority === 'critical' ? 'code_aware' : 'delay',
      reasons,
    },
  }
}

export async function fetchTicketsGroupedBySprint(): Promise<SprintTicketsGroup[]> {
  const rawSprints: SprintSummary[] = (await fetchSprints()) || []
  if (!Array.isArray(rawSprints) || rawSprints.length === 0) {
    return []
  }

  const ticketResults = await Promise.allSettled(
    rawSprints.map((sprint) => fetchSprintTickets(sprint.id))
  )

  return rawSprints.map((sprint, index) => {
    const result = ticketResults[index]
    const rawTickets = result.status === 'fulfilled' ? result.value : []

    const enrichedTickets: Ticket[] = rawTickets.map((ticket) => {
      const { risk_score, shap_explanation } = buildDynamicRiskInfo({
        status: ticket.status,
        priority: ticket.priority,
        story_points: ticket.story_points,
        assignee_id: ticket.assignee?.id,
        assignee_name: ticket.assignee?.name,
      })

      return {
        ...ticket,
        sprint_name: sprint.name,
        risk_score: ticket.risk_score || risk_score,
        shap_explanation: ticket.shap_explanation || shap_explanation,
      }
    })

    return {
      sprint,
      tickets: enrichedTickets,
    }
  })
}

export async function fetchTicketById(id: string): Promise<Ticket | null> {
  if (!id) return null

  // 1. Try dedicated backend endpoint first
  try {
    const res = await fetch(`${API_BASE_URL}/api/tickets/${encodeURIComponent(id)}`)
    if (res.ok) {
      const data = await res.json()
      if (data?.success && data.ticket) {
        const raw = data.ticket
        const assigneeName =
          raw.profiles?.full_name || raw.profiles?.email || 'Unassigned'
        const initials =
          assigneeName === 'Unassigned'
            ? 'UA'
            : assigneeName
                .split(' ')
                .map((part: string) => part[0])
                .join('')
                .slice(0, 2)
                .toUpperCase()

        const computedRisk = buildDynamicRiskInfo({
          status: raw.status,
          priority: raw.priority || 'medium',
          story_points: raw.story_points ?? 0,
          assignee_id: raw.assignee_id,
          assignee_name: assigneeName,
        })

        const dbRiskRecord = raw.risk_score_record
        const riskScore =
          typeof dbRiskRecord?.score === 'number'
            ? dbRiskRecord.score
            : computedRisk.risk_score

        const linkedPrs: LinkedPR[] = Array.isArray(raw.pull_requests)
          ? raw.pull_requests.map((pr: Record<string, unknown>) => ({
              id: String(pr.id || ''),
              number: Number(pr.pr_number || 0),
              title: String(pr.title || 'Pull Request'),
              lines_added: Number(pr.lines_added || 0),
              lines_deleted: Number(pr.lines_removed || 0),
              test_coverage_delta: Number(pr.test_coverage_delta || 0),
              review_status:
                pr.status === 'merged'
                  ? 'approved'
                  : Number(pr.review_count || 0) > 0
                    ? 'changes_requested'
                    : 'pending',
            }))
          : []

        return {
          id: raw.id,
          title: raw.title,
          description: raw.description || '',
          status: raw.status,
          assignee: {
            id: raw.assignee_id || '',
            name: assigneeName,
            initials,
          },
          story_points: raw.story_points ?? 0,
          priority: raw.priority || 'medium',
          risk_score: riskScore,
          risk_type: dbRiskRecord?.risk_type || computedRisk.shap_explanation.risk_type,
          shap_explanation:
            dbRiskRecord?.shap_explanation?.reasons?.length
              ? {
                  overall_score: riskScore,
                  risk_type: dbRiskRecord.risk_type || 'delay',
                  reasons: dbRiskRecord.shap_explanation.reasons,
                }
              : computedRisk.shap_explanation,
          linked_prs: linkedPrs,
          sprint_id: raw.sprint_id || '',
          sprint_name: raw.sprints?.name || 'Sprint',
          created_at: raw.created_at,
          updated_at: raw.updated_at,
        }
      }
    }
  } catch {
    // Fall back to searching live sprint tickets
  }

  // 2. Fallback: search live sprints & tickets fetched from existing endpoints
  try {
    const groups = await fetchTicketsGroupedBySprint()
    for (const group of groups) {
      const found = group.tickets.find((t) => t.id === id)
      if (found) {
        return {
          ...found,
          sprint_name: group.sprint.name,
        }
      }
    }
  } catch {
    // Return null below
  }

  return null
}
