---
"@rastrokit/ui": patch
"@rastrokit/desktop": patch
---

Simplify the horizontal and vertical TimerBar around AI actions and the focus timer. Keep the editable starting time and countdown settings, save the time entry directly on stop, and remove today's total, the extra logging button, addon shortcuts, and obsolete automation settings from the bar.

Show a flickering focus flame when the stopwatch reaches 30 minutes, including time entered before starting. In Pomodoro mode, the flame follows elapsed time. The flame speeds up every additional half hour, stays still while paused, and respects reduced motion.

Add direct widget shortcuts to Time Entries and Punch, and expose Timeline in both bars. Use the timeline icon for the Observar section in addon settings. Keep shortcut spacing consistent, enlarge mini-mode icons, and let users hide Settings and restore it with the expander.

Use Lucide's GraphPath export for Timeline and React Icons for GitHub links.

Make the widget's workspace avatar informational and add a visibility setting for it.

Show the expander only when a configurable item is hidden, and increase the vertical padding of the horizontal mini widget.
