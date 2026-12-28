'use client'

import { Check, ChevronsUpDown, Plus, X } from 'lucide-react'
import React, { useMemo, useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'

function normalizeTagKey(value: string): string {
  return value.trim().toLowerCase()
}

function mergeUniqueOptions(
  knownOptions: readonly string[],
  selectedValues: readonly string[],
): readonly string[] {
  const seen = new Set<string>()
  const merged: string[] = []

  for (const item of knownOptions) {
    const trimmed = item.trim()

    if (trimmed.length === 0 || seen.has(normalizeTagKey(trimmed))) {
      continue
    }

    seen.add(normalizeTagKey(trimmed))
    merged.push(trimmed)
  }

  for (const item of selectedValues) {
    const trimmed = item.trim()

    if (trimmed.length === 0 || seen.has(normalizeTagKey(trimmed))) {
      continue
    }

    seen.add(normalizeTagKey(trimmed))
    merged.push(trimmed)
  }

  return merged
}

export function MetadataMultiSelect({
  id,
  label,
  placeholder,
  emptyMessage,
  options,
  values,
  disabled,
  onChange,
}: {
  readonly id: string
  readonly label: string
  readonly placeholder: string
  readonly emptyMessage: string
  readonly options: readonly string[]
  readonly values: readonly string[]
  readonly disabled: boolean
  readonly onChange: (nextValues: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const allOptions = useMemo(
    () => mergeUniqueOptions(options, values),
    [options, values],
  )

  const selectedKeys = useMemo(
    () => new Set(values.map((item) => normalizeTagKey(item))),
    [values],
  )

  const filteredOptions = useMemo(() => {
    const query = normalizeTagKey(search)

    if (query.length === 0) {
      return allOptions
    }

    return allOptions.filter((option) =>
      normalizeTagKey(option).includes(query),
    )
  }, [allOptions, search])

  const trimmedSearch = search.trim()
  const canAddCustom =
    trimmedSearch.length > 0 &&
    !allOptions.some(
      (option) => normalizeTagKey(option) === normalizeTagKey(trimmedSearch),
    )

  function toggleValue(target: string) {
    const targetKey = normalizeTagKey(target)

    if (selectedKeys.has(targetKey)) {
      onChange(values.filter((item) => normalizeTagKey(item) !== targetKey))
      return
    }

    onChange([...values, target])
  }

  function handleAddCustom() {
    if (!canAddCustom) {
      return
    }

    onChange([...values, trimmedSearch])
    setSearch('')
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-muted-foreground text-xs font-medium">
        {label}
      </Label>

      <Popover
        open={open && !disabled}
        onOpenChange={(nextOpen) => {
          if (disabled) {
            return
          }

          setOpen(nextOpen)

          if (!nextOpen) {
            setSearch('')
          }
        }}
      >
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open && !disabled}
            disabled={disabled}
            className="h-auto min-h-9 w-full justify-between px-3 py-1.5 text-left font-normal"
          >
            <div className="flex flex-1 flex-wrap items-center gap-1">
              {values.length === 0 && (
                <span className="text-muted-foreground text-xs">
                  {placeholder}
                </span>
              )}

              {values.map((item) => (
                <Badge
                  key={item}
                  variant="secondary"
                  className="gap-1 pr-1 font-normal"
                >
                  <span>{item}</span>
                  {!disabled && (
                    <span
                      role="button"
                      tabIndex={0}
                      aria-label={`Remover ${item}`}
                      onClick={(event) => {
                        event.stopPropagation()
                        toggleValue(item)
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          event.stopPropagation()
                          toggleValue(item)
                        }
                      }}
                      className="hover:bg-muted-foreground/20 rounded-xs p-0.5"
                    >
                      <X className="size-3" />
                    </span>
                  )}
                </Badge>
              ))}
            </div>

            <ChevronsUpDown className="text-muted-foreground ml-2 size-3.5 shrink-0" />
          </Button>
        </PopoverTrigger>

        <PopoverContent
          align="start"
          className="w-80 p-2"
          onOpenAutoFocus={(event) => {
            event.preventDefault()
          }}
        >
          <div className="flex flex-col gap-2">
            <Input
              value={search}
              placeholder="Buscar ou digitar novo item..."
              aria-label={`Buscar em ${label}`}
              className="h-8 text-xs"
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()

                  if (canAddCustom) {
                    handleAddCustom()
                    return
                  }

                  const [firstMatch] = filteredOptions

                  if (firstMatch !== undefined) {
                    toggleValue(firstMatch)
                  }
                }
              }}
            />

            <div className="flex max-h-48 flex-col gap-0.5 overflow-y-auto">
              {filteredOptions.length === 0 && !canAddCustom && (
                <p className="text-muted-foreground px-2 py-3 text-center text-xs">
                  {emptyMessage}
                </p>
              )}

              {filteredOptions.map((option) => {
                const isSelected = selectedKeys.has(normalizeTagKey(option))

                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => toggleValue(option)}
                    className={cn(
                      'hover:bg-accent hover:text-accent-foreground flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs transition-colors',
                      isSelected && 'bg-accent/60 font-medium',
                    )}
                  >
                    <span
                      className={cn(
                        'border-primary flex size-3.5 shrink-0 items-center justify-center rounded-xs border',
                        isSelected
                          ? 'bg-primary text-primary-foreground'
                          : 'opacity-50',
                      )}
                    >
                      {isSelected && <Check className="size-2.5" />}
                    </span>
                    <span className="truncate">{option}</span>
                  </button>
                )
              })}

              {canAddCustom && (
                <button
                  type="button"
                  onClick={handleAddCustom}
                  className="hover:bg-accent hover:text-accent-foreground flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs font-medium transition-colors"
                >
                  <Plus className="size-3.5 shrink-0" />
                  <span className="truncate">Adicionar "{trimmedSearch}"</span>
                </button>
              )}
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}

export function TagListInput({
  id,
  label,
  placeholder,
  values,
  disabled,
  formatTag = (value: string) => value,
  parseTag = (raw: string) => raw.trim(),
  onChange,
}: {
  readonly id: string
  readonly label: string
  readonly placeholder: string
  readonly values: readonly string[]
  readonly disabled: boolean
  readonly formatTag?: (value: string) => string
  readonly parseTag?: (raw: string) => string
  readonly onChange: (nextValues: string[]) => void
}) {
  const [draft, setDraft] = useState('')

  function commitTag(rawValue: string) {
    const parsed = parseTag(rawValue)

    if (parsed.length === 0) {
      setDraft('')
      return
    }

    const exists = values.some((item) => item === parsed)

    if (!exists) {
      onChange([...values, parsed])
    }

    setDraft('')
  }

  function removeTag(target: string) {
    onChange(values.filter((item) => item !== target))
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-muted-foreground text-xs font-medium">
        {label}
      </Label>

      <div
        className={cn(
          'border-input bg-background flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border px-2.5 py-1.5',
          disabled && 'cursor-not-allowed opacity-50',
        )}
      >
        {values.map((item) => (
          <Badge
            key={item}
            variant="secondary"
            className="gap-1 pr-1 font-normal"
          >
            <span>{formatTag(item)}</span>
            {!disabled && (
              <button
                type="button"
                aria-label={`Remover ${formatTag(item)}`}
                onClick={() => removeTag(item)}
                className="hover:bg-muted-foreground/20 rounded-xs p-0.5"
              >
                <X className="size-3" />
              </button>
            )}
          </Badge>
        ))}

        <input
          id={id}
          type="text"
          value={draft}
          disabled={disabled}
          placeholder={values.length === 0 ? placeholder : 'Adicionar...'}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => {
            if (draft.trim().length > 0) {
              commitTag(draft)
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ',') {
              event.preventDefault()
              commitTag(draft)
              return
            }

            if (
              event.key === 'Backspace' &&
              draft.length === 0 &&
              values.length > 0
            ) {
              onChange(values.slice(0, values.length - 1))
            }
          }}
          className="placeholder:text-muted-foreground min-w-28 flex-1 bg-transparent text-xs outline-none disabled:cursor-not-allowed"
        />
      </div>
    </div>
  )
}

export function MetadataSingleSelect({
  id,
  label,
  placeholder,
  emptyMessage,
  options,
  value,
  disabled = false,
  testId,
  onChange,
}: {
  readonly id: string
  readonly label: string
  readonly placeholder: string
  readonly emptyMessage: string
  readonly options: readonly string[]
  readonly value: string
  readonly disabled?: boolean
  readonly testId?: string
  readonly onChange: (nextValue: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const allOptions = useMemo(
    () => mergeUniqueOptions(options, value.trim().length > 0 ? [value] : []),
    [options, value],
  )

  const filteredOptions = useMemo(() => {
    const query = normalizeTagKey(search)

    if (query.length === 0) {
      return allOptions
    }

    return allOptions.filter((option) =>
      normalizeTagKey(option).includes(query),
    )
  }, [allOptions, search])

  const trimmedSearch = search.trim()
  const canUseCustom =
    trimmedSearch.length > 0 &&
    !allOptions.some(
      (option) => normalizeTagKey(option) === normalizeTagKey(trimmedSearch),
    )

  function selectValue(nextValue: string) {
    onChange(nextValue)
    setOpen(false)
    setSearch('')
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-muted-foreground text-xs font-medium">
        {label}
      </Label>

      <Popover
        open={open && !disabled}
        onOpenChange={(nextOpen) => {
          if (disabled) {
            return
          }

          setOpen(nextOpen)

          if (!nextOpen) {
            setSearch('')
          }
        }}
      >
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open && !disabled}
            disabled={disabled}
            data-testid={testId}
            className="h-9 w-full justify-between px-3 font-normal"
          >
            <span
              className={cn(
                'truncate text-xs',
                value.trim().length === 0 && 'text-muted-foreground',
              )}
            >
              {value.trim().length > 0 ? value : placeholder}
            </span>

            <div className="ml-2 flex shrink-0 items-center gap-1">
              {value.trim().length > 0 && !disabled && (
                <span
                  role="button"
                  tabIndex={0}
                  aria-label={`Limpar ${label}`}
                  onClick={(event) => {
                    event.stopPropagation()
                    onChange('')
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      event.stopPropagation()
                      onChange('')
                    }
                  }}
                  className="hover:bg-muted-foreground/20 rounded-xs p-0.5"
                >
                  <X className="size-3" />
                </span>
              )}
              <ChevronsUpDown className="text-muted-foreground size-3.5" />
            </div>
          </Button>
        </PopoverTrigger>

        <PopoverContent
          align="start"
          className="w-72 p-2"
          onOpenAutoFocus={(event) => {
            event.preventDefault()
          }}
        >
          <div className="flex flex-col gap-2">
            <Input
              value={search}
              placeholder="Buscar ou digitar valor..."
              aria-label={`Buscar em ${label}`}
              className="h-8 text-xs"
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()

                  if (canUseCustom) {
                    selectValue(trimmedSearch)
                    return
                  }

                  const [firstMatch] = filteredOptions

                  if (firstMatch !== undefined) {
                    selectValue(firstMatch)
                  }
                }
              }}
            />

            <div className="flex max-h-48 flex-col gap-0.5 overflow-y-auto">
              {filteredOptions.length === 0 && !canUseCustom && (
                <p className="text-muted-foreground px-2 py-3 text-center text-xs">
                  {emptyMessage}
                </p>
              )}

              {filteredOptions.map((option) => {
                const isSelected =
                  normalizeTagKey(option) === normalizeTagKey(value)

                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => selectValue(option)}
                    className={cn(
                      'hover:bg-accent hover:text-accent-foreground flex w-full items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-left text-xs transition-colors',
                      isSelected && 'bg-accent font-medium',
                    )}
                  >
                    <span className="truncate">{option}</span>
                    {isSelected && <Check className="size-3.5 shrink-0" />}
                  </button>
                )
              })}

              {canUseCustom && (
                <button
                  type="button"
                  onClick={() => selectValue(trimmedSearch)}
                  className="hover:bg-accent hover:text-accent-foreground flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs font-medium transition-colors"
                >
                  <Plus className="size-3.5 shrink-0" />
                  <span className="truncate">Usar "{trimmedSearch}"</span>
                </button>
              )}
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}
