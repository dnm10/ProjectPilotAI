'use client'

import React, { useState } from 'react'
import type { ProjectReport, ReportAudience, ReportTaskItem } from '@/types'
import ReportProseViewer from './ReportProseViewer'
import {
  Copy,
  Check,
  Download,
  FileText,
  Printer,
  CheckCircle2,
  Clock,
  CircleDashed,
  ListChecks,
} from 'lucide-react'
import { toast } from '@/lib/toast'

interface ReportCardProps {
  report: ProjectReport
  activeAudience: ReportAudience
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '')
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

function triggerFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

function buildMarkdownReport(report: ProjectReport, activeAudience: ReportAudience): string {
  const isTechnical = activeAudience === 'technical'
  const activeProse = isTechnical
    ? report.technical_version_text
    : report.stakeholder_version_text

  const lines: string[] = [
    `# ${report.title || 'Weekly Sprint & Task Report'}`,
    `- **Week:** ${report.label || report.week_start} (${report.week_start})`,
    `- **Sprint:** ${report.sprint_name || 'Active Sprint'}`,
    `- **Audience:** ${isTechnical ? 'Technical' : 'Stakeholder'}`,
  ]

  if (report.key_metrics) {
    lines.push(
      `- **Velocity Completion:** ${report.key_metrics.velocity_completion}%`,
      `- **On-Time Probability:** ${report.key_metrics.on_time_probability}%`,
      `- **Flagged Risks:** ${report.key_metrics.high_risk_tickets_count}`
    )
  }

  lines.push('', activeProse)

  if (report.task_breakdown) {
    const b = report.task_breakdown
    const formatTaskGroup = (title: string, items: ReportTaskItem[]) => {
      lines.push('', `## ${title} (${items.length})`)
      if (items.length === 0) {
        lines.push('- None')
      } else {
        items.forEach((t) => {
          lines.push(`- **${t.title}** — ${t.assignee} (${t.story_points} pts, ${t.priority})`)
        })
      }
    }

    lines.push(
      '',
      '---',
      `## Weekly Task Tracking (${b.total_assigned} Assigned | ${b.completed_points}/${b.total_points} pts Done)`
    )
    formatTaskGroup('Completed', b.completed)
    formatTaskGroup('In Progress / Review', b.in_progress)
    formatTaskGroup('To Be Done', b.to_be_done)
  }

  return lines.join('\n')
}

export default function ReportCard({ report, activeAudience }: ReportCardProps) {
  const [copied, setCopied] = useState(false)

  const isTechnical = activeAudience === 'technical'
  const activeProse = isTechnical
    ? report.technical_version_text
    : report.stakeholder_version_text

  const breakdown = report.task_breakdown
  const safeWeekSlug = report.week_start || 'weekly'

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildMarkdownReport(report, activeAudience))
    } catch {
      // Ignore clipboard permission errors
    }
    setCopied(true)
    toast.success('Weekly report copied to clipboard', 'Copied')
    setTimeout(() => setCopied(false), 2000)
  }

  const handleDownloadMarkdown = () => {
    const markdown = buildMarkdownReport(report, activeAudience)
    triggerFileDownload(
      `projectpilot-report-${safeWeekSlug}-${activeAudience}.md`,
      markdown,
      'text/markdown;charset=utf-8'
    )
    toast.success('Markdown report downloaded', 'Export Complete')
  }

  const handleDownloadCsv = () => {
    const rows: string[] = [
      ['Week Start', 'Sprint', 'Task Title', 'Status', 'Priority', 'Story Points', 'Assignee'].join(','),
    ]

    const allTasks: ReportTaskItem[] = breakdown
      ? [...breakdown.completed, ...breakdown.in_progress, ...breakdown.to_be_done]
      : []

    allTasks.forEach((task) => {
      rows.push(
        [
          escapeCsvCell(report.week_start),
          escapeCsvCell(task.sprint_name || report.sprint_name || ''),
          escapeCsvCell(task.title),
          escapeCsvCell(task.status),
          escapeCsvCell(task.priority),
          escapeCsvCell(task.story_points),
          escapeCsvCell(task.assignee),
        ].join(',')
      )
    })

    triggerFileDownload(
      `projectpilot-tasks-${safeWeekSlug}.csv`,
      rows.join('\n'),
      'text/csv;charset=utf-8'
    )
    toast.success('Weekly task tracker downloaded as CSV', 'Export Complete')
  }

  const handleDownloadPDF = () => {
    const title = `${report.title || 'ProjectPilot AI Report'} (${report.label || report.week_start})`
    const printWindow = window.open('', '_blank')
    if (!printWindow) {
      toast.info('Popup blocked — downloading Markdown file instead', 'Download Fallback')
      handleDownloadMarkdown()
      return
    }

    const allTasks: ReportTaskItem[] = breakdown
      ? [...breakdown.completed, ...breakdown.in_progress, ...breakdown.to_be_done]
      : []

    const taskRowsHtml = allTasks
      .map(
        (t) => `
          <tr>
            <td>${escapeHtml(t.title)}</td>
            <td>${escapeHtml(t.status.replace('_', ' '))}</td>
            <td>${escapeHtml(t.priority)}</td>
            <td>${t.story_points}</td>
            <td>${escapeHtml(t.assignee)}</td>
          </tr>
        `
      )
      .join('')

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>${escapeHtml(title)}</title>
          <meta charset="utf-8" />
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0F172A; padding: 36px; line-height: 1.6; max-width: 840px; margin: 0 auto; }
            .header { border-bottom: 2px solid #E2E8F0; padding-bottom: 16px; margin-bottom: 24px; }
            .brand { color: #1F3864; font-size: 14px; font-weight: 700; }
            .title { font-size: 21px; font-weight: 700; margin-top: 8px; }
            .meta { font-size: 12px; color: #64748B; margin-top: 4px; }
            h3 { font-size: 15px; color: #1F3864; margin-top: 20px; border-bottom: 1px solid #E2E8F0; padding-bottom: 4px; }
            p { margin: 8px 0; font-size: 13px; color: #334155; }
            table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 12px; }
            th, td { border: 1px solid #E2E8F0; padding: 8px 10px; text-align: left; }
            th { background: #F8FAFC; font-weight: 600; color: #475569; }
            .footer { margin-top: 32px; padding-top: 12px; border-top: 1px solid #E2E8F0; font-size: 11px; color: #94A3B8; text-align: right; }
          </style>
        </head>
        <body>
          <div class="header">
            <div class="brand">ProjectPilot AI &bull; Weekly Report</div>
            <div class="title">${escapeHtml(report.title || 'Weekly Sprint & Task Report')}</div>
            <div class="meta">${escapeHtml(report.label || report.week_start)} &bull; ${escapeHtml(report.sprint_name || 'Sprint')} &bull; Audience: ${isTechnical ? 'Technical' : 'Stakeholder'}</div>
          </div>
          <div class="content">
            ${activeProse
              .split('\n\n')
              .map((block) => {
                if (block.startsWith('###')) {
                  return `<h3>${escapeHtml(block.replace(/^###\s*/, ''))}</h3>`
                }
                return `<p>${escapeHtml(block).replace(/\n/g, '<br/>')}</p>`
              })
              .join('')}
          </div>
          ${
            allTasks.length > 0
              ? `<h3>Weekly Task Breakdown (${allTasks.length} Assigned)</h3>
                 <table>
                   <thead><tr><th>Task</th><th>Status</th><th>Priority</th><th>Points</th><th>Assignee</th></tr></thead>
                   <tbody>${taskRowsHtml}</tbody>
                 </table>`
              : ''
          }
          <div class="footer">Generated on ${escapeHtml(new Date().toLocaleDateString())}</div>
        </body>
      </html>
    `

    printWindow.document.open()
    printWindow.document.write(htmlContent)
    printWindow.document.close()

    setTimeout(() => {
      printWindow.focus()
      printWindow.print()
    }, 250)
  }

  return (
    <div className="bg-white rounded-2xl border border-[#E2E8F0] p-6 sm:p-8 shadow-xs space-y-6">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-5 border-b border-[#E2E8F0]">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-[#4F46E5] flex items-center justify-center border border-indigo-100">
              <FileText className="w-4 h-4" />
            </div>
            <h2 className="text-[18px] font-bold text-[#0F172A] tracking-tight">
              {report.title || 'Weekly Sprint & Task Report'}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#64748B]">
            <span className="font-semibold text-[#0F172A] bg-slate-50 px-2.5 py-0.5 rounded-md border border-slate-200/80">
              {report.label || report.week_start}
            </span>
            <span>&bull;</span>
            <span>{report.sprint_name || 'Active Sprint'}</span>
            <span>&bull;</span>
            <span className="font-medium text-[#4F46E5]">
              {isTechnical ? 'Technical View' : 'Stakeholder View'}
            </span>
          </div>
        </div>

        {/* Download & Copy Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#64748B] hover:text-[#0F172A] bg-slate-50 hover:bg-slate-100 border border-[#E2E8F0] px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#0F172A] bg-white hover:bg-slate-50 border border-[#E2E8F0] px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#4F46E5]" />
            <span>Download .md</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#0F172A] bg-white hover:bg-slate-50 border border-[#E2E8F0] px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            <span>Download .csv</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPDF}
            className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {/* Weekly Task Tracking Summary */}
      {breakdown && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-[#E2E8F0] bg-slate-50/70 p-3.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#64748B] uppercase">
                <span>Assigned</span>
                <ListChecks className="w-3.5 h-3.5 text-[#1F3864]" />
              </div>
              <p className="text-[20px] font-bold text-[#0F172A] mt-1">
                {breakdown.total_assigned}
              </p>
              <p className="text-[11px] text-[#64748B]">{breakdown.total_points} story pts</p>
            </div>

            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-700 uppercase">
                <span>Completed</span>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              </div>
              <p className="text-[20px] font-bold text-emerald-800 mt-1">
                {breakdown.completed.length}
              </p>
              <p className="text-[11px] text-emerald-700">{breakdown.completed_points} pts done</p>
            </div>

            <div className="rounded-xl border border-blue-200/80 bg-blue-50/40 p-3.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-blue-700 uppercase">
                <span>In Progress</span>
                <Clock className="w-3.5 h-3.5 text-blue-600" />
              </div>
              <p className="text-[20px] font-bold text-blue-900 mt-1">
                {breakdown.in_progress.length}
              </p>
              <p className="text-[11px] text-blue-700">Active / in review</p>
            </div>

            <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-3.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-amber-800 uppercase">
                <span>To Be Done</span>
                <CircleDashed className="w-3.5 h-3.5 text-amber-600" />
              </div>
              <p className="text-[20px] font-bold text-amber-900 mt-1">
                {breakdown.to_be_done.length}
              </p>
              <p className="text-[11px] text-amber-800">Remaining To Do</p>
            </div>
          </div>

          {/* Detailed Task Lists */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {[
              { title: 'Completed', items: breakdown.completed, empty: 'No completed tasks yet', accent: 'text-emerald-700' },
              { title: 'In Progress / Review', items: breakdown.in_progress, empty: 'No tasks in progress', accent: 'text-blue-700' },
              { title: 'To Be Done', items: breakdown.to_be_done, empty: 'No remaining tasks', accent: 'text-amber-700' },
            ].map((col) => (
              <div
                key={col.title}
                className="rounded-xl border border-[#E2E8F0] bg-slate-50/40 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <h4 className={`text-[12px] font-bold uppercase tracking-wider ${col.accent}`}>
                    {col.title}
                  </h4>
                  <span className="text-[11px] font-semibold text-[#64748B]">
                    {col.items.length}
                  </span>
                </div>

                {col.items.length === 0 ? (
                  <p className="text-[12px] text-[#94A3B8] py-2">{col.empty}</p>
                ) : (
                  <ul className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {col.items.map((item) => (
                      <li
                        key={item.id}
                        className="rounded-lg bg-white border border-[#E2E8F0]/80 px-2.5 py-1.5 text-[12px]"
                      >
                        <p className="font-medium text-[#0F172A] truncate">{item.title}</p>
                        <p className="text-[11px] text-[#64748B]">
                          {item.assignee} &bull; {item.story_points} pts
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Prose Summary */}
      <div className="pt-2 border-t border-[#E2E8F0]">
        <ReportProseViewer proseText={activeProse} />
      </div>
    </div>
  )
}
