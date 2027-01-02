export function FlowSteps({
  label,
  steps,
  current,
}: {
  label: string
  steps: string[]
  current: number
}) {
  return (
    <ol
      aria-label={label}
      className="border-border/60 text-muted-foreground mb-6 flex flex-wrap items-center gap-x-5 gap-y-1 border-b pb-4 font-mono text-[11px]"
    >
      {steps.map((step, index) => {
        const number = index + 1
        const text = `${String(number).padStart(2, '0')} · ${step}`
        if (number !== current) return <li key={step}>{text}</li>

        return (
          <li
            key={step}
            aria-current="step"
            className="text-foreground font-semibold"
          >
            {text}
          </li>
        )
      })}
    </ol>
  )
}
