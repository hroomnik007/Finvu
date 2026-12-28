import { useMemo } from 'react'
import { PersonColorsContext } from '../hooks/usePersonColors'
import { useHousehold } from '../hooks/useHousehold'
import { personColors } from '../utils/personColor'

export function PersonColorsProvider({ children }: { children: React.ReactNode }) {
  const { household } = useHousehold()
  const colors = useMemo(() => personColors(household?.members ?? []), [household])
  return <PersonColorsContext.Provider value={colors}>{children}</PersonColorsContext.Provider>
}
