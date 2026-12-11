'use client'

import React, { useMemo, useState } from 'react'
import Link from 'next/link'
import { useGroupedTickets, useUpdateGroupedTicketStatus } from '@/hooks/useTickets'
import { formatShortTicketKey } from '@/lib/api/tickets'
import { Skeleton } from '@/components/ui/Skeleton'
import type { TicketStatus } from '@/types'
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Kanban,
  Plus,
  Search,
  Ticket as TicketIcon,
} from 'lucide-react'

const STATUS_LABELS: Record<TicketStatus, string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  in_review: 'In Review',
  done: 'Done',
}

const STATUS_STYLES: Record<TicketStatus, string> = {
  todo: 'bg-slate-100 text-slate-700 border-slate-200',
  in_progress: 'bg-blue-50 text-blue-700 border-blue-200',
  in_review: 'bg-amber-50 text-amber-700 border-amber-200',
  done: 'bg-emerald-50 text-emerald-700 border-emerald-200',
}

const PRIORITY_STYLES: Record<string, string> = {
  critical: 'bg-red-50 text-red-700 border-red-200',
  high: 'bg-orange-50 text-orange-700 border-orange-200',
  medium: 'bg-slate-100 text-slate-700 border-slate-200',
  low: 'bg-slate-50 text-slate-500 border-slate-200',
}

const SPRINT_STATUS_STYLES: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  planned: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  completed: 'bg-slate-100 text-slate-600 border-slate-200',
}

export default function TicketsPage() {
  const { data: sprintGroups = [], isLoading } = useGroupedTickets()
  const updateStatusMutation = useUpdateGroupedTicketStatus()

  const [searchQuery, setSearchQuery] = useState('')
  const [sprintFilter, setSprintFilter] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [priorityFilter, setPriorityFilter] = useState<string>('all')
  const [collapsedSprints, setCollapsedSprints] = useState<Record<string, boolean>>({})

  const toggleSprintCollapse = (sprintId: string) => {
    setCollapsedSprints((prev) => ({
      ...prev,
      [sprintId]: !prev[sprintId],
    }))
  }

  const totalAllTickets = useMemo(
    () => sprintGroups.reduce((sum, g) => sum + g.tickets.length, 0),
    [sprintGroups]
  )

  const filteredGroups = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()

    return sprintGroups
      .filter((group) => sprintFilter === 'all' || group.sprint.id === sprintFilter)
      .map((group) => {
        const matchingTickets = group.tickets.filter((ticket) => {
          if (statusFilter !== 'all' && ticket.status !== statusFilter) return false
          if (priorityFilter !== 'all' && ticket.priority !== priorityFilter) return false

          if (query) {
            const key = formatShortTicketKey(ticket.id).toLowerCase()
            const matchesTitle = ticket.title.toLowerCase().includes(query)
            const matchesAssignee = ticket.assignee.name.toLowerCase().includes(query)
            const matchesKey = key.includes(query) || ticket.id.toLowerCase().includes(query)
            if (!matchesTitle && !matchesAssignee && !matchesKey) return false
          }

          return true
        })

        return {
          ...group,
          tickets: matchingTickets,
        }
      })
      .filter((group) => {
        const hasFilters =
          Boolean(query) || statusFilter !== 'all' || priorityFilter !== 'all'
        return hasFilters ? group.tickets.length > 0 : true
      })
  }, [sprintGroups, sprintFilter, statusFilter, priorityFilter, searchQuery])

  const filteredTicketCount = useMemo(
    () => filteredGroups.reduce((sum, g) => sum + g.tickets.length, 0),
    [filteredGroups]
  )

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-bold text-[#0F172A] tracking-tight">
            Tickets
          </h1>
          <p className="text-[13px] text-[#64748B] mt-0.5">
            {isLoading
              ? 'Loading sprint tickets...'
              : `${filteredTicketCount} of ${totalAllTickets} ticket(s) organized across ${sprintGroups.length} sprint(s)`}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/sprints/board"
            className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 text-[#0F172A] border border-[#E2E8F0] px-3.5 py-2 rounded-lg text-[13px] font-semibold transition-colors"
          >
            <Kanban className="w-4 h-4 text-[#4F46E5]" />
            <span>Sprint Board</span>
          </Link>

          <Link
            href="/sprints/plan"
            className="inline-flex items-center gap-1.5 bg-[#4F46E5] hover:bg-[#4338CA] text-white px-3.5 py-2 rounded-lg text-[13px] font-semibold transition-colors shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Plan Sprint</span>
          </Link>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-3.5 shadow-xs flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search tickets by title, ID, or assignee..."
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#4F46E5] focus:outline-none"
          />
        </div>

        <select
          value={sprintFilter}
          onChange={(e) => setSprintFilter(e.target.value)}
          className="h-9 px-3 rounded-lg border border-[#E2E8F0] bg-white text-[13px] font-medium text-[#0F172A] focus:border-[#4F46E5] focus:outline-none cursor-pointer"
        >
          <option value="all">All Sprints</option>
          {sprintGroups.map((group) => (
            <option key={group.sprint.id} value={group.sprint.id}>
              {group.sprint.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 px-3 rounded-lg border border-[#E2E8F0] bg-white text-[13px] font-medium text-[#0F172A] focus:border-[#4F46E5] focus:outline-none cursor-pointer"
        >
          <option value="all">All Statuses</option>
          <option value="todo">To Do</option>
          <option value="in_progress">In Progress</option>
          <option value="in_review">In Review</option>
          <option value="done">Done</option>
        </select>

        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="h-9 px-3 rounded-lg border border-[#E2E8F0] bg-white text-[13px] font-medium text-[#0F172A] focus:border-[#4F46E5] focus:outline-none cursor-pointer"
        >
          <option value="all">All Priorities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
      </div>

      {/* Loading Skeleton */}
      {isLoading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-3"
            >
              <Skeleton className="h-5 w-48 rounded-md" />
              <Skeleton className="h-12 w-full rounded-lg" />
              <Skeleton className="h-12 w-full rounded-lg" />
            </div>
          ))}
        </div>
      ) : filteredGroups.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-[#CBD5E1] py-14 px-6 text-center">
          <TicketIcon className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h2 className="text-[15px] font-semibold text-[#0F172A]">
            {totalAllTickets === 0 ? 'No sprint tickets yet' : 'No matching tickets'}
          </h2>
          <p className="text-[13px] text-[#64748B] mt-1 max-w-md mx-auto">
            {totalAllTickets === 0
              ? 'Create a sprint in Sprint Planning to generate and assign tickets.'
              : 'Try adjusting your search or filter selections.'}
          </p>
          {totalAllTickets === 0 && (
            <Link
              href="/sprints/plan"
              className="inline-flex items-center gap-1.5 mt-4 bg-[#4F46E5] hover:bg-[#4338CA] text-white px-4 py-2 rounded-lg text-[13px] font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Create First Sprint</span>
            </Link>
          )}
        </div>
      ) : (
        /* Sprint Groups */
        <div className="space-y-5">
          {filteredGroups.map(({ sprint, tickets }) => {
            const isCollapsed = Boolean(collapsedSprints[sprint.id])
            const doneCount = tickets.filter((t) => t.status === 'done').length
            const totalPoints = tickets.reduce((sum, t) => sum + (t.story_points || 0), 0)
            const sprintStatus = (sprint.status || 'planned').toLowerCase()

            return (
              <section
                key={sprint.id}
                className="bg-white rounded-xl border border-[#E2E8F0] shadow-xs overflow-hidden"
              >
                {/* Sprint Header */}
                <div className="px-5 py-3.5 bg-slate-50/70 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => toggleSprintCollapse(sprint.id)}
                    className="flex items-center gap-2.5 text-left cursor-pointer group"
                  >
                    {isCollapsed ? (
                      <ChevronRight className="w-4 h-4 text-[#64748B] group-hover:text-[#0F172A]" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#64748B] group-hover:text-[#0F172A]" />
                    )}

                    <span className="text-[15px] font-bold text-[#0F172A]">
                      {sprint.name}
                    </span>

                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border capitalize ${
                        SPRINT_STATUS_STYLES[sprintStatus] || SPRINT_STATUS_STYLES.planned
                      }`}
                    >
                      {sprintStatus}
                    </span>
                  </button>

                  <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#64748B]">
                    {sprint.start_date && sprint.end_date && (
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays className="w-3.5 h-3.5" />
                        {sprint.start_date} &ndash; {sprint.end_date}
                      </span>
                    )}

                    <span className="font-medium text-[#0F172A]">
                      {doneCount}/{tickets.length} done &bull; {totalPoints} pts
                    </span>

                    <Link
                      href="/sprints/board"
                      className="text-[12px] font-semibold text-[#4F46E5] hover:text-[#4338CA] hover:underline"
                    >
                      Open Board &rarr;
                    </Link>
                  </div>
                </div>

                {/* Tickets List */}
                {!isCollapsed && (
                  tickets.length === 0 ? (
                    <div className="px-5 py-8 text-center text-[13px] text-[#64748B]">
                      No tickets in this sprint yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#E2E8F0]">
                      {tickets.map((ticket) => {
                        const priority = (ticket.priority || 'medium').toLowerCase()

                        return (
                          <div
                            key={ticket.id}
                            className="px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/60 transition-colors"
                          >
                            {/* Left: Key + Title + Description preview */}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2.5">
                                <span className="text-[11px] font-mono font-semibold text-[#64748B] bg-slate-100 px-2 py-0.5 rounded shrink-0">
                                  {formatShortTicketKey(ticket.id)}
                                </span>

                                <Link
                                  href={`/tickets/${ticket.id}`}
                                  className="text-[14px] font-semibold text-[#0F172A] hover:text-[#4F46E5] transition-colors truncate"
                                >
                                  {ticket.title}
                                </Link>
                              </div>

                              {ticket.description && (
                                <p className="text-[12px] text-[#64748B] mt-1 line-clamp-1 pl-0.5">
                                  {ticket.description}
                                </p>
                              )}
                            </div>

                            {/* Right: Priority, Assignee, Points, Status */}
                            <div className="flex flex-wrap items-center gap-3 shrink-0">
                              <span
                                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border capitalize ${
                                  PRIORITY_STYLES[priority] || PRIORITY_STYLES.medium
                                }`}
                              >
                                {priority}
                              </span>

                              <div className="flex items-center gap-1.5 min-w-[120px]">
                                <div className="w-6 h-6 rounded-full bg-[#1F3864] text-white flex items-center justify-center text-[10px] font-bold shrink-0">
                                  {ticket.assignee?.initials || 'UA'}
                                </div>
                                <span className="text-[12px] text-[#0F172A] truncate max-w-[110px]">
                                  {ticket.assignee?.name || 'Unassigned'}
                                </span>
                              </div>

                              <span className="text-[11px] font-semibold bg-slate-100 text-[#0F172A] px-2.5 py-1 rounded-md min-w-[52px] text-center">
                                {ticket.story_points} pts
                              </span>

                              <select
                                aria-label={`Status for ${ticket.title}`}
                                value={ticket.status}
                                onChange={(e) =>
                                  updateStatusMutation.mutate({
                                    ticketId: ticket.id,
                                    sprintId: sprint.id,
                                    newStatus: e.target.value as TicketStatus,
                                  })
                                }
                                className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border cursor-pointer focus:outline-none ${
                                  STATUS_STYLES[ticket.status] || STATUS_STYLES.todo
                                }`}
                              >
                                {(Object.keys(STATUS_LABELS) as TicketStatus[]).map((statusKey) => (
                                  <option key={statusKey} value={statusKey}>
                                    {STATUS_LABELS[statusKey]}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )
                )}
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
