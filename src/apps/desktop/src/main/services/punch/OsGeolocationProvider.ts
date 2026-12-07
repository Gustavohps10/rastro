import { execFile } from 'node:child_process'

import type { CorePunchGeolocation } from '@rastrokit/application'
import { isRecord, isString } from '@rastrokit/shared/helpers'

export interface IGeolocationProvider {
  getCurrentLocation(): Promise<CorePunchGeolocation | undefined>
}

export class NoOpGeolocationProvider implements IGeolocationProvider {
  public async getCurrentLocation(): Promise<CorePunchGeolocation | undefined> {
    return undefined
  }
}

const WINRT_GEOLOCATOR_SCRIPT = [
  'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
  "$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]",
  '[Windows.Devices.Geolocation.Geolocator,Windows.Devices.Geolocation,ContentType=WindowsRuntime] | Out-Null',
  '$geo = New-Object Windows.Devices.Geolocation.Geolocator',
  '$op = $geo.GetGeopositionAsync()',
  '$task = $asTaskGeneric.MakeGenericMethod([Windows.Devices.Geolocation.Geoposition]).Invoke($null, @($op))',
  '$task.Wait(5000) | Out-Null',
  'if ($task.IsCompleted -and -not $task.IsFaulted) {',
  '  $c = $task.Result.Coordinate',
  '  $p = $c.Point.Position',
  '  @{ latitude = $p.Latitude; longitude = $p.Longitude; accuracy = $c.Accuracy; source = $c.PositionSource.ToString() } | ConvertTo-Json -Compress',
  '}',
].join('; ')

function mapWindowsPositionSource(source: string | undefined): string {
  if (source === undefined) return 'os'
  const normalized = source.trim().toLowerCase()
  if (normalized === 'wifi') return 'network/wifi'
  if (normalized === 'cellular') return 'network/cellular'
  if (normalized === 'satellite') return 'gps'
  return 'os'
}

function parseGeolocationJson(
  stdout: string,
): CorePunchGeolocation | undefined {
  const trimmed = stdout.trim()
  if (trimmed.length === 0) return undefined

  let parsed: object
  try {
    const raw = JSON.parse(trimmed)
    if (!isRecord(raw)) return undefined
    parsed = raw
  } catch {
    return undefined
  }

  if (!isRecord(parsed)) return undefined
  const latitude = parsed['latitude']
  const longitude = parsed['longitude']
  const accuracy = parsed['accuracy']

  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    typeof accuracy !== 'number'
  ) {
    return undefined
  }

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    !Number.isFinite(accuracy)
  ) {
    return undefined
  }

  const rawSource = isString(parsed['source']) ? parsed['source'] : undefined

  return {
    latitude,
    longitude,
    accuracy: Math.round(accuracy),
    timestamp: Date.now(),
    provider: mapWindowsPositionSource(rawSource),
  }
}

export class OsGeolocationProvider implements IGeolocationProvider {
  public async getCurrentLocation(): Promise<CorePunchGeolocation | undefined> {
    if (process.platform !== 'win32') return undefined

    return new Promise<CorePunchGeolocation | undefined>((resolve) => {
      execFile(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-Command',
          WINRT_GEOLOCATOR_SCRIPT,
        ],
        { timeout: 6500, windowsHide: true },
        (error, stdout) => {
          if (error !== null) {
            resolve(undefined)
            return
          }

          resolve(parseGeolocationJson(stdout))
        },
      )
    })
  }
}
