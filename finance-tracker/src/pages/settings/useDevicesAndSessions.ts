import { useEffect, useState } from 'react'
import { deletePinDevice, deleteSessionById, getPinDevices, getSessions, type PinDevice } from '../../api/auth'
import type { UserSession } from '../../types'

/** Loads sessions (and PIN devices when a PIN is set) while `active`. */
export function useDevicesAndSessions(active: boolean, hasPin: boolean) {
  const [sessions, setSessions] = useState<UserSession[]>([])
  const [sessionsLoading, setSessionsLoading] = useState(false)
  const [sessionDeletingId, setSessionDeletingId] = useState<string | null>(null)

  useEffect(() => {
    if (!active) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading flag of the fetch this effect starts
    setSessionsLoading(true)
    getSessions().then(setSessions).catch(() => {}).finally(() => setSessionsLoading(false))
  }, [active])

  async function handleDeleteSession(id: string) {
    setSessionDeletingId(id)
    try {
      await deleteSessionById(id)
      setSessions(prev => prev.filter(s => s.id !== id))
    } catch { /* ignore */ }
    finally { setSessionDeletingId(null) }
  }

  // PIN devices ("PIN rýchly prístup")
  const [pinDevices, setPinDevices] = useState<PinDevice[]>([])
  const [pinDevicesLoading, setPinDevicesLoading] = useState(false)
  const [pinDeviceDeletingId, setPinDeviceDeletingId] = useState<string | null>(null)
  const [pinDeviceConfirmId, setPinDeviceConfirmId] = useState<string | null>(null)

  useEffect(() => {
    if (!active || !hasPin) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading flag of the fetch this effect starts
    setPinDevicesLoading(true)
    getPinDevices().then(setPinDevices).catch(() => {}).finally(() => setPinDevicesLoading(false))
  }, [active, hasPin])

  async function handleRevokePinDevice(id: string) {
    setPinDeviceDeletingId(id)
    try {
      await deletePinDevice(id)
      setPinDevices(prev => prev.filter(d => d.id !== id))
    } catch { /* ignore */ }
    finally { setPinDeviceDeletingId(null); setPinDeviceConfirmId(null) }
  }

  // Revoking the device you're currently signed in on needs an extra warning
  // — it silently kills PIN login for this exact browser.
  function requestRevokePinDevice(device: PinDevice) {
    if (device.isCurrentDevice) { setPinDeviceConfirmId(device.id); return }
    void handleRevokePinDevice(device.id)
  }

  return {
    sessions, sessionsLoading, sessionDeletingId, handleDeleteSession,
    pinDevices, pinDevicesLoading, pinDeviceDeletingId, pinDeviceConfirmId, setPinDeviceConfirmId,
    handleRevokePinDevice, requestRevokePinDevice,
  }
}

export type DevicesAndSessions = ReturnType<typeof useDevicesAndSessions>
