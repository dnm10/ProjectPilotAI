import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { updateTicketStatus } from '@/lib/api/sprints'
import {
  fetchTicketById,
  fetchTicketsGroupedBySprint,
  type SprintTicketsGroup,
} from '@/lib/api/tickets'
import type { Ticket, TicketStatus } from '@/types'

export function useGroupedTickets() {
  return useQuery<SprintTicketsGroup[]>({
    queryKey: ['tickets', 'grouped'],
    queryFn: fetchTicketsGroupedBySprint,
  })
}

export function useTicket(id: string) {
  return useQuery<Ticket | null>({
    queryKey: ['ticket', id],
    queryFn: () => fetchTicketById(id),
    enabled: Boolean(id),
  })
}

export function useUpdateGroupedTicketStatus() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      ticketId,
      newStatus,
    }: {
      ticketId: string
      sprintId: string
      newStatus: TicketStatus
    }) => updateTicketStatus(ticketId, newStatus),
    onMutate: async ({ ticketId, sprintId, newStatus }) => {
      await queryClient.cancelQueries({ queryKey: ['tickets', 'grouped'] })
      const previousGroups =
        queryClient.getQueryData<SprintTicketsGroup[]>(['tickets', 'grouped']) || []

      queryClient.setQueryData<SprintTicketsGroup[]>(
        ['tickets', 'grouped'],
        previousGroups.map((group) => ({
          ...group,
          tickets: group.tickets.map((ticket) =>
            ticket.id === ticketId ? { ...ticket, status: newStatus } : ticket
          ),
        }))
      )

      const previousTicket = queryClient.getQueryData<Ticket | null>(['ticket', ticketId])
      if (previousTicket) {
        queryClient.setQueryData(['ticket', ticketId], {
          ...previousTicket,
          status: newStatus,
        })
      }

      return { previousGroups, previousTicket, sprintId, ticketId }
    },
    onError: (_err, _vars, context) => {
      if (context?.previousGroups) {
        queryClient.setQueryData(['tickets', 'grouped'], context.previousGroups)
      }
      if (context?.previousTicket) {
        queryClient.setQueryData(['ticket', context.ticketId], context.previousTicket)
      }
    },
    onSettled: (_data, _error, vars) => {
      queryClient.invalidateQueries({ queryKey: ['tickets', 'grouped'] })
      queryClient.invalidateQueries({ queryKey: ['tickets', vars.sprintId] })
      queryClient.invalidateQueries({ queryKey: ['ticket', vars.ticketId] })
      queryClient.invalidateQueries({ queryKey: ['workload'] })
      queryClient.invalidateQueries({ queryKey: ['burnout-signals'] })
      queryClient.invalidateQueries({ queryKey: ['developer-drilldown'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      queryClient.invalidateQueries({ queryKey: ['riskScores'] })
      queryClient.invalidateQueries({ queryKey: ['report'] })
    },
  })
}
