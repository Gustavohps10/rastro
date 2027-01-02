import { beforeEach, describe, expect, it } from 'vitest'

import { useAddonJobsStore } from './addonJobsStore'

describe('useAddonJobsStore', () => {
  beforeEach(() => {
    useAddonJobsStore.setState({ jobs: [] })
  })

  it('enqueues jobs and prevents duplicate active jobs for the same addonId', () => {
    const first = useAddonJobsStore.getState().enqueueJob({
      addonId: 'redmine',
      addonName: 'Redmine',
      version: '1.0.0',
      operation: 'install',
      downloadUrl: 'https://example.com/redmine.zip',
    })

    const duplicate = useAddonJobsStore.getState().enqueueJob({
      addonId: 'redmine',
      addonName: 'Redmine',
      version: '1.0.0',
      operation: 'install',
      downloadUrl: 'https://example.com/redmine.zip',
    })

    expect(duplicate.id).toBe(first.id)
    expect(useAddonJobsStore.getState().jobs).toHaveLength(1)
  })

  it('allows multiple distinct addons to be queued simultaneously', () => {
    useAddonJobsStore.getState().enqueueJob({
      addonId: 'redmine',
      addonName: 'Redmine',
      version: '1.0.0',
      operation: 'install',
      downloadUrl: 'https://example.com/redmine.zip',
    })

    useAddonJobsStore.getState().enqueueJob({
      addonId: 'jira',
      addonName: 'Jira',
      version: '2.0.0',
      operation: 'update',
      source: 'auto',
      downloadUrl: 'https://example.com/jira.zip',
    })

    const jobs = useAddonJobsStore.getState().jobs
    expect(jobs).toHaveLength(2)
    expect(jobs.map((j) => j.addonId)).toContain('redmine')
    expect(jobs.map((j) => j.addonId)).toContain('jira')
  })

  it('tracks progress, error, retry, and clearCompleted accurately', () => {
    const job = useAddonJobsStore.getState().enqueueJob({
      addonId: 'discord',
      addonName: 'Discord',
      version: '0.5.0',
      operation: 'update',
      downloadUrl: 'https://example.com/discord.zip',
    })

    useAddonJobsStore.getState().markRunning(job.id, 'Starting...')
    useAddonJobsStore.getState().updateProgress(job.id, 62)

    let current = useAddonJobsStore.getState().jobs[0]
    expect(current.status).toBe('running')
    expect(current.progress).toBe(62)

    useAddonJobsStore.getState().markError(job.id, 'NETWORK_ERROR')
    current = useAddonJobsStore.getState().jobs[0]
    expect(current.status).toBe('error')
    expect(current.errorMessage).toBe('NETWORK_ERROR')

    useAddonJobsStore.getState().retryJob(job.id)
    current = useAddonJobsStore.getState().jobs[0]
    expect(current.status).toBe('queued')
    expect(current.progress).toBe(0)
    expect(current.errorMessage).toBeNull()

    useAddonJobsStore.getState().markDone(job.id, 'Done!')
    expect(useAddonJobsStore.getState().jobs[0].status).toBe('done')

    useAddonJobsStore.getState().clearCompleted()
    expect(useAddonJobsStore.getState().jobs).toHaveLength(0)
  })
})
