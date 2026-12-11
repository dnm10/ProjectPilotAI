import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  buildWelcomeMessage,
  clearStoredChatHistory,
  fetchChatHistory,
  fetchProjectChatContext,
  saveStoredChatHistory,
  sendChatMessage,
  type ProjectChatContext,
} from '@/lib/api/chat'
import type { ChatMessage } from '@/types'

function formatCurrentTime(): string {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function useProjectChatContext() {
  return useQuery<ProjectChatContext>({
    queryKey: ['chat', 'context'],
    queryFn: fetchProjectChatContext,
    staleTime: 30_000,
  })
}

export function useChatHistory(context?: ProjectChatContext) {
  const teamKey = context?.teamId || 'default'

  return useQuery<ChatMessage[]>({
    queryKey: ['chat', 'history', teamKey],
    queryFn: () => fetchChatHistory(context),
    enabled: Boolean(context),
  })
}

export function useSendMessage(context?: ProjectChatContext) {
  const queryClient = useQueryClient()
  const teamKey = context?.teamId || 'default'
  const queryKey = ['chat', 'history', teamKey]

  return useMutation({
    mutationFn: async (text: string) => {
      const current = queryClient.getQueryData<ChatMessage[]>(queryKey) || []
      return sendChatMessage(text, current, context)
    },
    onMutate: async (newText: string) => {
      await queryClient.cancelQueries({ queryKey })
      const previousMessages = queryClient.getQueryData<ChatMessage[]>(queryKey) || []

      const userMessage: ChatMessage = {
        id: `temp-${Date.now()}`,
        sender: 'user',
        text: newText,
        timestamp: formatCurrentTime(),
      }

      const nextMessages = [...previousMessages, userMessage]
      queryClient.setQueryData<ChatMessage[]>(queryKey, nextMessages)
      saveStoredChatHistory(context?.teamId ?? null, nextMessages)

      return { previousMessages }
    },
    onSuccess: (assistantReply) => {
      queryClient.setQueryData<ChatMessage[]>(queryKey, (old = []) => {
        const updated = [...old, assistantReply]
        saveStoredChatHistory(context?.teamId ?? null, updated)
        return updated
      })
    },
    onError: (_err, _vars, contextData) => {
      if (contextData?.previousMessages) {
        queryClient.setQueryData(queryKey, contextData.previousMessages)
        saveStoredChatHistory(context?.teamId ?? null, contextData.previousMessages)
      }
    },
  })
}

export function useResetChat(context?: ProjectChatContext) {
  const queryClient = useQueryClient()

  return () => {
    if (!context) return
    const teamKey = context.teamId || 'default'
    clearStoredChatHistory(context.teamId)
    const freshWelcome = [buildWelcomeMessage(context)]
    saveStoredChatHistory(context.teamId, freshWelcome)
    queryClient.setQueryData<ChatMessage[]>(['chat', 'history', teamKey], freshWelcome)
  }
}
