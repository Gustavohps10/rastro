import { useParams } from 'react-router-dom'

import { QualityGateSettings } from '@/components/settings/quality-gate-settings'

export function Quality() {
  const { workspaceId } = useParams()

  return (
    <div className="pb-12">
      <QualityGateSettings key={workspaceId} />
    </div>
  )
}
