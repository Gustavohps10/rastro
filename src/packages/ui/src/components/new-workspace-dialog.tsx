import { zodResolver } from '@hookform/resolvers/zod'
import { ImageIcon, Loader2, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { cn } from '@/lib/utils'

const identitySchema = z.object({
  name: z.string().trim().min(3, 'Use pelo menos 3 caracteres.'),
  description: z.string().trim().max(500, 'Use até 500 caracteres.'),
})

type WorkspaceIdentity = z.infer<typeof identitySchema>

interface WorkspaceAvatarFile {
  file: File
  preview: string
}

export function NewWorkspaceDialog({
  isOpen,
  onClose,
  onWorkspaceCreated,
}: {
  isOpen: boolean
  onClose: () => void
  onWorkspaceCreated: (id: string) => void
}) {
  const { create } = useWorkspace()
  const nameId = useId()
  const descriptionId = useId()
  const avatarHelpId = useId()
  const avatarInput = useRef<HTMLInputElement>(null)
  const [avatar, setAvatar] = useState<WorkspaceAvatarFile>()
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<WorkspaceIdentity>({
    resolver: zodResolver(identitySchema),
    defaultValues: { name: '', description: '' },
  })
  const initials = watch('name')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join('')
    .toLocaleUpperCase()
  const avatarAction = avatar ? 'Alterar imagem' : 'Enviar logotipo'

  useEffect(() => {
    if (!avatar) return
    return () => URL.revokeObjectURL(avatar.preview)
  }, [avatar])

  function closeDialog() {
    reset()
    setAvatar(undefined)
    onClose()
  }

  async function saveWorkspace({ name, description }: WorkspaceIdentity) {
    let avatarFile: Uint8Array | undefined

    if (avatar) {
      const image = await avatar.file.arrayBuffer().catch(() => undefined)

      if (!image) {
        toast.error('Falha ao ler a imagem do workspace.')
        return
      }

      avatarFile = new Uint8Array(image)
    }

    const workspace = await create({
      name,
      description: description.length > 0 ? description : undefined,
      avatarFile,
    }).catch(() => undefined)

    if (!workspace) return
    closeDialog()
    onWorkspaceCreated(workspace.id)
  }

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (open || isSubmitting) return
        closeDialog()
      }}
    >
      <DialogContent className="flex max-h-[85vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
        <DialogHeader className="shrink-0 px-6 pt-6 pr-12 pb-4">
          <DialogTitle>Novo workspace</DialogTitle>
          <DialogDescription>
            Crie um espaço para organizar suas entradas de tempo.
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex min-h-0 flex-col"
          onSubmit={handleSubmit(saveWorkspace)}
          aria-busy={isSubmitting}
        >
          <div className="flex min-h-0 flex-col gap-5 overflow-y-auto px-6 pb-6">
            <div className="flex items-center gap-4">
              <button
                type="button"
                tabIndex={-1}
                aria-label="Selecionar logotipo"
                disabled={isSubmitting}
                onClick={() => avatarInput.current?.click()}
                className={cn(
                  'group relative flex size-16 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 transition-colors disabled:cursor-default disabled:opacity-60',
                  avatar
                    ? 'border-border enabled:hover:border-primary/50'
                    : 'border-muted-foreground/30 bg-muted/40 enabled:hover:border-primary/50 enabled:hover:bg-muted/60 border-dashed',
                )}
              >
                {avatar && (
                  <>
                    <img
                      src={avatar.preview}
                      alt=""
                      className="size-full object-cover"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-enabled:group-hover:opacity-100">
                      <ImageIcon className="size-4 text-white" />
                    </span>
                  </>
                )}
                {!avatar && initials && (
                  <span className="text-muted-foreground font-bold">
                    {initials}
                  </span>
                )}
                {!avatar && !initials && (
                  <ImageIcon className="text-muted-foreground/50 size-5" />
                )}
              </button>

              <input
                ref={avatarInput}
                type="file"
                accept="image/*"
                hidden
                disabled={isSubmitting}
                onChange={(event) => {
                  const file = event.currentTarget.files?.item(0)
                  event.currentTarget.value = ''
                  if (!file) return

                  if (file.size > 2 * 1024 * 1024) {
                    toast.error('Escolha uma imagem de até 2 MB.')
                    return
                  }

                  setAvatar({ file, preview: URL.createObjectURL(file) })
                }}
              />

              <div className="flex min-w-0 flex-col items-start gap-1">
                <button
                  type="button"
                  aria-describedby={avatarHelpId}
                  disabled={isSubmitting}
                  onClick={() => avatarInput.current?.click()}
                  className="text-foreground text-left text-xs font-semibold underline-offset-2 enabled:hover:underline disabled:opacity-60"
                >
                  {avatarAction}
                </button>
                <p
                  id={avatarHelpId}
                  className="text-muted-foreground text-[11px]"
                >
                  PNG, JPG ou SVG. Máx 2 MB.
                </p>
                {avatar && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setAvatar(undefined)}
                    className="text-destructive/80 enabled:hover:text-destructive flex items-center gap-1 text-[11px] disabled:opacity-60"
                  >
                    <X className="size-3" />
                    Remover
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor={nameId}>Nome</Label>
              <Input
                id={nameId}
                data-testid="workspace-name-input"
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? `${nameId}-error` : undefined}
                {...register('name')}
              />
              {errors.name && (
                <p id={`${nameId}-error`} className="text-destructive text-sm">
                  {errors.name.message}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor={descriptionId}>Descrição (opcional)</Label>
              <Textarea
                id={descriptionId}
                rows={3}
                maxLength={500}
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.description)}
                {...register('description')}
              />
            </div>
          </div>

          <DialogFooter className="bg-muted/20 shrink-0 border-t px-6 py-4">
            <Button
              type="button"
              variant="outline"
              onClick={closeDialog}
              disabled={isSubmitting}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && (
                <Loader2 data-icon="inline-start" className="animate-spin" />
              )}
              Criar workspace
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
