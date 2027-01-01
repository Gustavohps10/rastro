import {
  ActivitiesLayout,
  AddonsLayout,
  AppLayout,
  TimeEntriesLayout,
  WidgetLayout,
  WorkspaceLayout,
} from '@rastrokit/ui/layouts'
import { PerfProfiler } from '@rastrokit/ui/lib'
import { Error } from '@rastrokit/ui/pages/error'
import { NotFound } from '@rastrokit/ui/pages/not-found'
import { TimeEntries } from '@rastrokit/ui/pages/time-entries'
import { WorkspaceEntry } from '@rastrokit/ui/pages/workspace-entry'
import { Skeleton } from '@rastrokit/ui/skeleton'
import { lazy, type ReactNode, Suspense } from 'react'
import { createHashRouter, Navigate } from 'react-router-dom'

const Activities = lazy(() =>
  import('@rastrokit/ui/pages/activities').then((m) => ({
    default: m.Activities,
  })),
)
const Backlog = lazy(() =>
  import('@rastrokit/ui/pages/activities').then((m) => ({
    default: m.Backlog,
  })),
)
const AddonView = lazy(() =>
  import('@rastrokit/ui/pages/addon-view').then((m) => ({
    default: m.AddonView,
  })),
)
const Analytics = lazy(() =>
  import('@rastrokit/ui/pages/analytics').then((m) => ({
    default: m.Analytics,
  })),
)
const CodeReview = lazy(() =>
  import('@rastrokit/ui/pages/code-review').then((m) => ({
    default: m.CodeReview,
  })),
)
const Metrics = lazy(() =>
  import('@rastrokit/ui/pages/metrics').then((m) => ({ default: m.Metrics })),
)
const Monitoring = lazy(() =>
  import('@rastrokit/ui/pages/monitoring').then((m) => ({
    default: m.Monitoring,
  })),
)
const Notes = lazy(() =>
  import('@rastrokit/ui/pages/notes').then((m) => ({ default: m.Notes })),
)
const Punch = lazy(() =>
  import('@rastrokit/ui/pages/punch').then((m) => ({ default: m.Punch })),
)
const Quality = lazy(() =>
  import('@rastrokit/ui/pages/quality').then((m) => ({ default: m.Quality })),
)
const TimeEntriesCalendar = lazy(() =>
  import('@rastrokit/ui/pages/time-entries').then((m) => ({
    default: m.TimeEntriesCalendar,
  })),
)
const TimeEntriesTimesheet = lazy(() =>
  import('@rastrokit/ui/pages/time-entries').then((m) => ({
    default: m.TimeEntriesTimesheet,
  })),
)
const TimerWidget = lazy(() =>
  import('@rastrokit/ui/pages/widgets').then((m) => ({
    default: m.TimerWidget,
  })),
)
const WorkspaceSettings = lazy(() =>
  import('@rastrokit/ui/pages/workspace-settings').then((m) => ({
    default: m.WorkspaceSettings,
  })),
)

function RouteSuspense({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 flex-col gap-3 p-6">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-32 w-full" />
        </div>
      }
    >
      {children}
    </Suspense>
  )
}

export const router = createHashRouter([
  // 1. ROTAS ISOLADAS DE WIDGETS (Fora do AppLayout)
  {
    path: 'widgets',
    element: <WidgetLayout />,
    errorElement: <Error />,
    children: [
      {
        errorElement: <Error />,
        children: [
          {
            path: 'timer',
            element: (
              <RouteSuspense>
                <TimerWidget />
              </RouteSuspense>
            ),
          },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
  {
    path: 'workspaces/:workspaceId/widgets',
    element: <WidgetLayout />,
    errorElement: <Error />,
    children: [
      {
        errorElement: <Error />,
        children: [
          {
            path: 'timer',
            element: (
              <RouteSuspense>
                <TimerWidget />
              </RouteSuspense>
            ),
          },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },

  // 2. APLICAÇÃO PRINCIPAL (Com AppRail, Sidebars e Layout Padrão)
  {
    path: '/',
    element: <AppLayout />,
    errorElement: <Error />,
    children: [
      {
        errorElement: <Error />,
        children: [
          { index: true, element: <WorkspaceEntry /> },
          {
            path: 'workspaces',
            element: <WorkspaceEntry autoRedirect={false} />,
          },
          {
            path: 'workspaces/:workspaceId',
            element: <WorkspaceLayout />,
            children: [
              {
                errorElement: <Error />,
                children: [
                  {
                    index: true,
                    element: <Navigate to="time-entries" replace />,
                  },
                  {
                    path: 'notes',
                    element: (
                      <RouteSuspense>
                        <PerfProfiler id="Notes">
                          <Notes />
                        </PerfProfiler>
                      </RouteSuspense>
                    ),
                  },
                  {
                    path: 'time-entries',
                    element: <TimeEntriesLayout />,
                    children: [
                      {
                        errorElement: <Error />,
                        children: [
                          {
                            index: true,
                            element: (
                              <PerfProfiler id="TimeEntries">
                                <TimeEntries />
                              </PerfProfiler>
                            ),
                          },
                          {
                            path: 'calendar',
                            element: (
                              <RouteSuspense>
                                <PerfProfiler id="TimeEntriesCalendar">
                                  <TimeEntriesCalendar />
                                </PerfProfiler>
                              </RouteSuspense>
                            ),
                          },
                          {
                            path: 'timesheet',
                            element: (
                              <RouteSuspense>
                                <PerfProfiler id="TimeEntriesTimesheet">
                                  <TimeEntriesTimesheet />
                                </PerfProfiler>
                              </RouteSuspense>
                            ),
                          },
                          { path: '*', element: <NotFound /> },
                        ],
                      },
                    ],
                  },
                  {
                    path: 'my-metric',
                    element: (
                      <RouteSuspense>
                        <PerfProfiler id="Metrics">
                          <Metrics />
                        </PerfProfiler>
                      </RouteSuspense>
                    ),
                  },
                  {
                    path: 'punch',
                    element: (
                      <RouteSuspense>
                        <PerfProfiler id="Punch">
                          <Punch />
                        </PerfProfiler>
                      </RouteSuspense>
                    ),
                  },
                  {
                    path: 'watch',
                    element: (
                      <RouteSuspense>
                        <PerfProfiler id="Monitoring">
                          <Monitoring />
                        </PerfProfiler>
                      </RouteSuspense>
                    ),
                  },
                  {
                    path: 'analytics',
                    element: (
                      <RouteSuspense>
                        <PerfProfiler id="Analytics">
                          <Analytics />
                        </PerfProfiler>
                      </RouteSuspense>
                    ),
                  },
                  {
                    path: 'analytics/:pageId',
                    element: (
                      <RouteSuspense>
                        <PerfProfiler id="Analytics">
                          <Analytics />
                        </PerfProfiler>
                      </RouteSuspense>
                    ),
                  },
                  {
                    path: 'quality',
                    element: (
                      <RouteSuspense>
                        <PerfProfiler id="Quality">
                          <Quality />
                        </PerfProfiler>
                      </RouteSuspense>
                    ),
                  },
                  {
                    path: 'code-review',
                    element: (
                      <RouteSuspense>
                        <PerfProfiler id="CodeReview">
                          <CodeReview />
                        </PerfProfiler>
                      </RouteSuspense>
                    ),
                  },
                  {
                    path: 'activities',
                    element: <ActivitiesLayout />,
                    children: [
                      {
                        errorElement: <Error />,
                        children: [
                          {
                            index: true,
                            element: (
                              <RouteSuspense>
                                <PerfProfiler id="Activities">
                                  <Activities />
                                </PerfProfiler>
                              </RouteSuspense>
                            ),
                          },
                          {
                            path: 'backlog',
                            element: (
                              <RouteSuspense>
                                <PerfProfiler id="Backlog">
                                  <Backlog />
                                </PerfProfiler>
                              </RouteSuspense>
                            ),
                          },
                          { path: '*', element: <NotFound /> },
                        ],
                      },
                    ],
                  },
                  {
                    path: 'settings',
                    element: (
                      <RouteSuspense>
                        <PerfProfiler id="WorkspaceSettings">
                          <WorkspaceSettings />
                        </PerfProfiler>
                      </RouteSuspense>
                    ),
                  },
                  {
                    path: 'addons',
                    element: (
                      <PerfProfiler id="AddonsLayout">
                        <AddonsLayout />
                      </PerfProfiler>
                    ),
                  },
                  {
                    path: 'addons/:addonId/:viewId',
                    element: (
                      <RouteSuspense>
                        <AddonView />
                      </RouteSuspense>
                    ),
                  },
                  { path: '*', element: <NotFound /> },
                ],
              },
            ],
          },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
])
