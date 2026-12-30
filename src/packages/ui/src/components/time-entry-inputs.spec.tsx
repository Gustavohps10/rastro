import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { TimeEntryInputs } from './time-entry-inputs'

describe('TimeEntryInputs live sync while editing', () => {
  it('syncs duration > 0 immediately onChange while editing from 00:00:00 without requiring blur', () => {
    const onChange = vi.fn()

    render(
      <TimeEntryInputs
        startDate="2026-12-30T00:00:00.000Z"
        endDate="2026-12-30T00:00:00.000Z"
        timeSpent={0}
        onChange={onChange}
      />,
    )

    const durationInput = screen.getByTestId('time-entry-duration-input')
    fireEvent.focus(durationInput)
    fireEvent.change(durationInput, { target: { value: '01:00:00' } })

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        startDate: '2026-12-30T00:00:00.000Z',
        endDate: '2026-12-30T01:00:00.000Z',
        timeSpent: 1,
      }),
    )
  })

  it('syncs valid end time immediately onChange while editing from zero duration without requiring blur', () => {
    const onChange = vi.fn()

    render(
      <TimeEntryInputs
        startDate="2026-12-30T03:00:00.000Z"
        endDate="2026-12-30T03:00:00.000Z"
        timeSpent={0}
        onChange={onChange}
      />,
    )

    const startInput = screen.getByTestId(
      'time-entry-start-time-input',
    ) as HTMLInputElement
    const endInput = screen.getByTestId(
      'time-entry-end-time-input',
    ) as HTMLInputElement

    const [startHourStr, startMinuteStr] = startInput.value.split(':')
    const nextHour = String((Number(startHourStr) + 1) % 24).padStart(2, '0')
    const nextEndValue = `${nextHour}:${startMinuteStr}`

    fireEvent.focus(endInput)
    fireEvent.change(endInput, { target: { value: nextEndValue } })

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        timeSpent: 1,
      }),
    )
  })

  it('does not call onChange when duration is still zero or invalid', () => {
    const onChange = vi.fn()

    render(
      <TimeEntryInputs
        startDate="2026-12-30T00:00:00.000Z"
        endDate="2026-12-30T00:00:00.000Z"
        timeSpent={0}
        onChange={onChange}
      />,
    )

    const durationInput = screen.getByTestId('time-entry-duration-input')
    fireEvent.focus(durationInput)
    fireEvent.change(durationInput, { target: { value: '00:00:00' } })

    expect(onChange).not.toHaveBeenCalled()
  })
})
