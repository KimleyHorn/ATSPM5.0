import { Approach, Location } from '@/api/config'
import { useLatestVersionOfAllLocations } from '@/features/locations/api'
import { configRequest } from '@/lib/axios'
import { useNotificationStore } from '@/stores/notifications'
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  Typography,
} from '@mui/material'
import { useEffect, useMemo, useState } from 'react'
import { useLocationStore } from './locationStore'

type SourceOption = {
  id: number
  locationIdentifier: string
  primaryName: string
  secondaryName: string
}

export default function CopyApproachFromLocationDialog({
  onClose,
}: {
  onClose: () => void
}) {
  const destination = useLocationStore((state) => state.location)
  const copyApproach = useLocationStore(
    (state) => state.copyApproachFromLocation
  )
  const addNotification = useNotificationStore((state) => state.addNotification)
  const { data: locationsData } = useLatestVersionOfAllLocations()
  const [sourceId, setSourceId] = useState<number | null>(null)
  const [source, setSource] = useState<Location | null>(null)
  const [approachId, setApproachId] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const locations = useMemo<SourceOption[]>(
    () =>
      (locationsData?.value || [])
        .filter(
          (location) =>
            location.locationIdentifier !== destination?.locationIdentifier
        )
        .map((location) => ({
          id: Number(location.id),
          locationIdentifier: location.locationIdentifier,
          primaryName: location.primaryName || '',
          secondaryName: location.secondaryName || '',
        })),
    [locationsData, destination?.locationIdentifier]
  )

  useEffect(() => {
    if (!sourceId) {
      setSource(null)
      return
    }

    let active = true
    setLoading(true)
    setError('')
    setSource(null)
    configRequest<{ value: Location[] }>({
      url: `/Location/${sourceId}`,
      method: 'GET',
      params: {
        $expand: 'approaches($expand=Detectors($expand=DetectionTypes))',
      },
    })
      .then((result) => {
        if (!active) return
        const location = result.value?.[0]
        if (!location) {
          setError('Could not load the source location.')
          return
        }
        setSource(location)
      })
      .catch(() => {
        if (active) setError('Could not load the source approaches.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [sourceId])

  const approaches = source?.approaches || []
  const selectedApproach = approaches.find((approach) => approach.id === approachId)

  const handleCopy = () => {
    if (!selectedApproach) return
    copyApproach(selectedApproach)
    addNotification({
      type: 'success',
      title: 'Approach added as a draft',
      message: 'Set detector channels and save the copied approach.',
    })
    onClose()
  }

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Copy Approach from Another Location</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'grid', gap: 2, pt: 1 }}>
          <Typography>
            Choose a source location and approach to add to{' '}
            {destination?.locationIdentifier}.
          </Typography>
          {error && <Alert severity="error">{error}</Alert>}
          <Autocomplete
            options={locations}
            value={locations.find((location) => location.id === sourceId) || null}
            onChange={(_, location) => {
              setSourceId(location?.id ?? null)
              setSource(null)
              setApproachId(null)
            }}
            getOptionLabel={(location) =>
              `${location.locationIdentifier} - ${location.primaryName} ${location.secondaryName}`
            }
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(params) => (
              <TextField {...params} label="Source Location" />
            )}
          />
          <Autocomplete
            options={approaches}
            value={selectedApproach || null}
            onChange={(_, approach) => setApproachId(approach?.id ?? null)}
            getOptionLabel={(approach) =>
              `${approach.description || 'Approach'} — phase ${approach.protectedPhaseNumber ?? 0} (${approach.detectors?.length || 0} detectors)`
            }
            isOptionEqualToValue={(option, value) => option.id === value.id}
            disabled={!source || loading}
            renderInput={(params) => (
              <TextField {...params} label="Approach to Copy" />
            )}
          />
          {loading && <Typography>Loading approaches...</Typography>}
          {source && approaches.length === 0 && (
            <Typography>This location has no approaches to copy.</Typography>
          )}
          <Typography variant="body2" color="text.secondary">
            The copy will appear as a draft. Assign detector channels for the
            destination, then save the approach.
          </Typography>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          onClick={handleCopy}
          variant="contained"
          disabled={!selectedApproach || loading}
        >
          Add Copy
        </Button>
      </DialogActions>
    </Dialog>
  )
}
