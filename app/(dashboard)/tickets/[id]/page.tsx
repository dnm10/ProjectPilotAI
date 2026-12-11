'use client'

import React, { useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { useTicket, useUpdateGroupedTicketStatus } from '@/hooks/useTickets'
import { formatShortTicketKey } from '@/lib/api/tickets'
import RiskExplainPanel from '@/components/features/tickets/RiskExplainPanel'
import type { TicketStatus } from '@/types'
import { ArrowLeft, GitPullRequest, ShieldAlert } from 'lucide-react'

const STATUS_LABELS: Record<TicketStatus, string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  in_review: 'In Review',
  done: 'Done',
}

const STATUS_BADGE_STYLES: Record<TicketStatus, string> = {
  todo: 'bg-slate-100 text-slate-700',
  in_progress: 'bg-blue-100 text-blue-700',
  in_review: 'bg-amber-100 text-amber-800',
  done: 'bg-emerald-100 text-emerald-700',
}

const PRIORITY_TEXT_STYLES: Record<string, string> = {
  critical: 'text-[#DC2626]',
  high: 'text-orange-600',
  medium: 'text-[#0F172A]',
  low: 'text-[#64748B]',
}

function formatDateDisplay(value?: string): string {
  if (!value) return '—'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export default function TicketDetailPage() {
  const params = useParams()
  const ticketId = (params?.id as string) || ''
  const { data: ticket, isLoading } = useTicket(ticketId)
  const updateStatusMutation = useUpdateGroupedTicketStatus()
  const [activeTab, setActiveTab] = useState<'overview' | 'prs' | 'activity'>('overview')

  if (isLoading) {
    return (
      <div className="p-8 text-[13px] text-[#64748B]">
        Loading ticket {formatShortTicketKey(ticketId)}...
      </div>
    )
  }

  if (!ticket) {
    return (
      <div className="p-8 space-y-3">
        <p className="text-[14px] font-semibold text-red-600">
          Ticket not found.
        </p>
        <Link
          href="/tickets"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#4F46E5] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Tickets</span>
        </Link>
      </div>
    )
  }

  const shortKey = formatShortTicketKey(ticket.id)
  const priorityKey = (ticket.priority || 'medium').toLowerCase()
  const linkedPrs = ticket.linked_prs || []

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb Navigation */}
      <div className="flex items-center gap-2 text-[12px]">
        <Link
          href="/tickets"
          className="flex items-center gap-1 font-medium text-[#64748B] hover:text-[#0F172A] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Tickets</span>
        </Link>
        <span className="text-[#64748B]">/</span>
        <Link
          href="/sprints/board"
          className="font-medium text-[#64748B] hover:text-[#0F172A] transition-colors"
        >
          {ticket.sprint_name || 'Sprint Board'}
        </Link>
        <span className="text-[#64748B]">/</span>
        <span className="font-semibold text-[#0F172A]">{shortKey}</span>
      </div>

      {/* Main 2-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column */}
        <div className="lg:col-span-8 space-y-6">
          {/* Header Card */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-[11px] font-bold text-[#64748B] tracking-wider uppercase">
                {shortKey}
              </span>

              <div className="flex items-center gap-2">
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                    STATUS_BADGE_STYLES[ticket.status] || STATUS_BADGE_STYLES.todo
                  }`}
                >
                  {STATUS_LABELS[ticket.status] || ticket.status}
                </span>

                <select
                  aria-label="Update ticket status"
                  value={ticket.status}
                  onChange={(e) =>
                    updateStatusMutation.mutate({
                      ticketId: ticket.id,
                      sprintId: ticket.sprint_id,
                      newStatus: e.target.value as TicketStatus,
                    })
                  }
                  className="text-[12px] font-medium border border-[#E2E8F0] rounded-lg px-2.5 py-1 bg-white text-[#0F172A] focus:outline-none focus:border-[#4F46E5] cursor-pointer"
                >
                  {(Object.keys(STATUS_LABELS) as TicketStatus[]).map((statusKey) => (
                    <option key={statusKey} value={statusKey}>
                      Move to {STATUS_LABELS[statusKey]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <h1 className="text-[20px] font-bold text-[#0F172A] mt-2">
              {ticket.title}
            </h1>
          </div>

          {/* Risk Explain Panel */}
          {ticket.shap_explanation && (
            <RiskExplainPanel
              score={ticket.risk_score}
              riskType={ticket.risk_type === 'code_aware' ? 'Code-Aware' : 'Delivery'}
              reasons={ticket.shap_explanation.reasons}
            />
          )}

          {/* Tabbed Section */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-sm">
            <div className="flex items-center border-b border-[#E2E8F0] px-6">
              {[
                { key: 'overview', label: 'Overview' },
                { key: 'prs', label: `Linked Pull Requests (${linkedPrs.length})` },
                { key: 'activity', label: 'Activity' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key as 'overview' | 'prs' | 'activity')}
                  className={`py-3.5 px-4 text-[13px] font-medium border-b-2 -mb-px transition-colors cursor-pointer ${
                    activeTab === tab.key
                      ? 'border-[#4F46E5] text-[#4F46E5] font-semibold'
                      : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="p-6">
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  <div>
                    <h3 className="text-[12px] font-bold uppercase tracking-wider text-[#64748B] mb-2">
                      Description
                    </h3>
                    <p className="text-[13px] text-[#0F172A] leading-relaxed whitespace-pre-wrap">
                      {ticket.description || 'No description provided for this ticket.'}
                    </p>
                  </div>

                  <div>
                    <h3 className="text-[12px] font-bold uppercase tracking-wider text-[#64748B] mb-3">
                      Linked Pull Requests
                    </h3>
                    {linkedPrs.length === 0 ? (
                      <p className="text-[13px] text-[#64748B]">
                        No pull requests linked to this ticket yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {linkedPrs.map((pr) => (
                          <div
                            key={pr.id}
                            className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-[#E2E8F0] bg-slate-50/50"
                          >
                            <div className="flex items-center gap-2.5">
                              <GitPullRequest className="w-4 h-4 text-[#4F46E5]" />
                              <span className="text-[13px] font-semibold text-[#0F172A]">
                                #{pr.number} &bull; {pr.title}
                              </span>
                            </div>

                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-mono font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">
                                +{pr.lines_added} / -{pr.lines_deleted} lines
                              </span>
                              <span className="text-[11px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded capitalize">
                                {pr.review_status.replace('_', ' ')}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'prs' && (
                <div className="text-[13px] text-[#64748B]">
                  {linkedPrs.length > 0
                    ? `${linkedPrs.length} linked pull request(s) found for this ticket.`
                    : 'No linked commits or pull requests synced for this ticket yet.'}
                </div>
              )}

              {activeTab === 'activity' && (
                <div className="space-y-2 text-[13px] text-[#64748B]">
                  <p>
                    Created on <span className="font-medium text-[#0F172A]">{formatDateDisplay(ticket.created_at)}</span>
                  </p>
                  <p>
                    Last updated on <span className="font-medium text-[#0F172A]">{formatDateDisplay(ticket.updated_at)}</span>
                  </p>
                  <p>
                    Current status: <span className="font-medium text-[#0F172A]">{STATUS_LABELS[ticket.status]}</span>
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column - Metadata Sidebar */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-sm space-y-4">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                Assignee
              </p>
              <p className="text-[13px] font-semibold text-[#0F172A] mt-0.5">
                {ticket.assignee.name}
              </p>
            </div>

            <div className="pt-3 border-t border-[#E2E8F0]">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                Sprint
              </p>
              <p className="text-[13px] font-semibold text-[#0F172A] mt-0.5">
                {ticket.sprint_name || 'Unassigned Sprint'}
              </p>
            </div>

            <div className="pt-3 border-t border-[#E2E8F0]">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                Story Points
              </p>
              <p className="text-[13px] font-semibold text-[#0F172A] mt-0.5">
                {ticket.story_points}
              </p>
            </div>

            <div className="pt-3 border-t border-[#E2E8F0]">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                Priority
              </p>
              <p
                className={`text-[13px] font-semibold mt-0.5 capitalize ${
                  PRIORITY_TEXT_STYLES[priorityKey] || 'text-[#0F172A]'
                }`}
              >
                {priorityKey}
              </p>
            </div>

            {ticket.bus_factor_note && (
              <div className="pt-3 border-t border-[#E2E8F0]">
                <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 flex items-center gap-1">
                  <ShieldAlert className="w-3 h-3" />
                  Bus Factor Note
                </p>
                <p className="text-[12px] text-amber-900 font-medium mt-0.5 bg-amber-50 p-2 rounded border border-amber-200">
                  {ticket.bus_factor_note}
                </p>
              </div>
            )}

            <div className="pt-3 border-t border-[#E2E8F0]">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                Created
              </p>
              <p className="text-[12px] text-[#64748B] mt-0.5">
                {formatDateDisplay(ticket.created_at)}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
