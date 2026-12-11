'use client'

import React from 'react'
import { Users } from 'lucide-react'
import { useWorkload } from '@/hooks/useWorkload'
import { useCurrentUserRole } from '@/hooks/useTeamMembers'
import WorkloadCapacityChart from '@/components/features/workload/WorkloadCapacityChart'
import WellbeingSignalsCard from '@/components/features/workload/WellbeingSignalsCard'
import DeveloperDrilldownModal from '@/components/features/workload/DeveloperDrilldownModal'
import WorkloadSkeleton from '@/components/features/workload/WorkloadSkeleton'

export default function WorkloadPage() {
  const { data: workloadData = [], isLoading } = useWorkload()
  const { isLead } = useCurrentUserRole()

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Top Header */}
      <div>
        <h1 className="text-[24px] font-bold text-[#0F172A] tracking-tight flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-slate-100 text-[#1F3864] flex items-center justify-center border border-[#E2E8F0] shadow-xs">
            <Users className="w-5 h-5" />
          </div>
          Team Workload &amp; Capacity
        </h1>
      </div>

      {isLoading ? (
        <WorkloadSkeleton />
      ) : (
        <>
          <WorkloadCapacityChart data={workloadData} />
          {isLead ? <WellbeingSignalsCard /> : null}
        </>
      )}

      <DeveloperDrilldownModal />
    </div>
  )
}
