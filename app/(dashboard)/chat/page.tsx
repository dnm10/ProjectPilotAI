'use client'

import React, { useRef, useEffect } from 'react'
import Link from 'next/link'
import { useChatDraftStore } from '@/store/useChatDraftStore'
import {
  useChatHistory,
  useProjectChatContext,
  useResetChat,
  useSendMessage,
} from '@/hooks/useChat'
import {
  ArrowUp,
  ArrowUpRight,
  Bot,
  Loader2,
  RotateCcw,
} from 'lucide-react'

const DEFAULT_SUGGESTIONS = [
  'Which tickets have high risk right now?',
  'What is our current sprint progress?',
  'Who has the highest workload?',
  'Summarize recent alerts and activity',
]

function renderFormattedText(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={index} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      )
    }
    return <React.Fragment key={index}>{part}</React.Fragment>
  })
}

export default function ChatAssistantPage() {
  const { draftMessage, setDraftMessage, clearDraft } = useChatDraftStore()
  const { data: chatContext, isLoading: isContextLoading } = useProjectChatContext()
  const { data: messages = [], isLoading: isHistoryLoading } = useChatHistory(chatContext)
  const sendMessageMutation = useSendMessage(chatContext)
  const resetChat = useResetChat(chatContext)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const isLoading = isContextLoading || isHistoryLoading
  const suggestions = chatContext?.suggestions || DEFAULT_SUGGESTIONS
  const teamLabel = chatContext?.teamName || 'ProjectPilot'
  const sprintLabel =
    chatContext?.activeSprint?.name || chatContext?.stats.sprintName || 'Active Sprint'
  const showStarterPrompts = !isLoading && messages.length <= 1

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sendMessageMutation.isPending])

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!draftMessage.trim() || sendMessageMutation.isPending) return

    const textToSend = draftMessage
    clearDraft()
    await sendMessageMutation.mutateAsync(textToSend)
  }

  const handleSuggestionClick = (prompt: string) => {
    setDraftMessage(prompt)
    inputRef.current?.focus()
  }

  return (
    <div className="flex flex-col h-[calc(100vh-116px)] max-w-3xl mx-auto">
      {/* Sober Header */}
      <header className="flex items-center justify-between pb-4 border-b border-slate-200/80">
        <div className="min-w-0">
          <h1 className="text-[17px] font-semibold text-slate-900 tracking-tight">
            ProjectPilot Assistant
          </h1>
          <div className="flex items-center gap-2 mt-0.5 text-[12px] text-slate-500">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
            <span className="truncate">
              {teamLabel} &middot; {sprintLabel}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={resetChat}
          disabled={isLoading || sendMessageMutation.isPending}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-40"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>New chat</span>
        </button>
      </header>

      {/* Message Stream */}
      <div className="flex-1 overflow-y-auto py-6 space-y-6 pr-1">
        {isLoading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-[13px] text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
            <span>Loading project context...</span>
          </div>
        ) : (
          <>
            {messages.map((msg) => {
              const isUser = msg.sender === 'user'

              if (isUser) {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[78%] rounded-2xl rounded-br-sm bg-[#1F3864] text-white px-4 py-2.5 text-[13.5px] leading-relaxed">
                      <p className="whitespace-pre-wrap">{msg.text}</p>
                      <span className="block text-[10px] text-slate-300/80 mt-1 text-right">
                        {msg.timestamp}
                      </span>
                    </div>
                  </div>
                )
              }

              return (
                <div key={msg.id} className="flex items-start gap-3">
                  <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200/80 text-slate-600 flex items-center justify-center shrink-0 mt-0.5">
                    <Bot className="w-3.5 h-3.5" />
                  </div>

                  <div className="flex-1 min-w-0 max-w-[85%]">
                    <div className="rounded-2xl rounded-tl-sm bg-white border border-slate-200/80 px-4 py-3 text-[13.5px] leading-6 text-slate-700">
                      <p className="whitespace-pre-wrap">{renderFormattedText(msg.text)}</p>

                      {msg.source_chips && msg.source_chips.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap gap-1.5">
                          {msg.source_chips.slice(0, 3).map((chip) => (
                            <Link
                              key={chip.id}
                              href={chip.url}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 text-[11px] font-medium border border-slate-200/70 transition-colors"
                            >
                              <span>{chip.label}</span>
                              <ArrowUpRight className="w-2.5 h-2.5 text-slate-400" />
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>

                    <span className="block text-[10.5px] text-slate-400 mt-1 pl-1">
                      {msg.timestamp}
                    </span>
                  </div>
                </div>
              )
            })}

            {/* Starter Prompts (shown only before conversation begins) */}
            {showStarterPrompts && (
              <div className="pl-10 pt-1">
                <p className="text-[11.5px] font-medium text-slate-400 mb-2.5">
                  Try asking
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {suggestions.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => handleSuggestionClick(item)}
                      className="text-left rounded-xl border border-slate-200/80 bg-white hover:bg-slate-50 hover:border-slate-300 px-3.5 py-2.5 text-[12.5px] text-slate-700 transition-colors cursor-pointer"
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* Minimal Thinking Indicator */}
        {sendMessageMutation.isPending && (
          <div className="flex items-start gap-3">
            <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200/80 text-slate-600 flex items-center justify-center shrink-0">
              <Bot className="w-3.5 h-3.5" />
            </div>
            <div className="rounded-2xl rounded-tl-sm bg-white border border-slate-200/80 px-4 py-2.5 flex items-center gap-2 text-[13px] text-slate-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />
              <span>Checking {teamLabel} data...</span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Clean Input Composer */}
      <form onSubmit={handleSend} className="pt-3 border-t border-slate-200/60">
        <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-1.5 focus-within:border-slate-400 transition-colors">
          <input
            ref={inputRef}
            type="text"
            value={draftMessage}
            onChange={(e) => setDraftMessage(e.target.value)}
            placeholder={`Ask about ${teamLabel}, ${sprintLabel}, risks, or workload...`}
            className="flex-1 py-1.5 text-[13.5px] text-slate-900 bg-transparent focus:outline-none placeholder:text-slate-400"
          />
          <button
            type="submit"
            disabled={!draftMessage.trim() || sendMessageMutation.isPending}
            aria-label="Send message"
            className="w-8 h-8 rounded-lg bg-[#1F3864] hover:bg-[#162a4d] text-white flex items-center justify-center transition-colors disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed shrink-0 cursor-pointer"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
        </div>
      </form>
    </div>
  )
}
