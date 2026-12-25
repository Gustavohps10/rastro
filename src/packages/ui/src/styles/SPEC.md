# Spec — Design System, Temas (`tweakcn` / `shadcn`) e CSS (`packages/ui/src/styles`)

> [!IMPORTANT]
> **Leitura obrigatória antes de alterar qualquer arquivo em `src/styles/` ou adicionar classes/estilos em componentes de `@rastrokit/ui`.**

---

## 1. O que FAZER

1. **Seguir estritamente os padrões do `shadcn/ui` e `tweakcn`:**
   - Todos os temas do Rastro (`caffeine`, `mordern-minimal`, `purple`, `redmine`, `sccp`, `supabase`, `unicive` — em light e dark) compartilham os mesmos tokens semânticos do `shadcn/tweakcn`.
   - Usar **sempre** tokens semânticos via utilitários Tailwind: `bg-background`, `bg-card`, `bg-muted`, `bg-accent`, `text-foreground`, `text-muted-foreground`, `text-accent-foreground`, `border-border`, `bg-primary`, `text-primary-foreground`, `text-destructive`, etc.
2. **Manter interações e hovers naturais do `shadcn`:**
   - Botões secundários, split buttons e itens de popover devem usar o padrão neutro (`bg-background border-border text-foreground hover:bg-accent hover:text-accent-foreground`), evitando tinturas artificiais em `primary` quando o componente não for o CTA principal.
3. **Usar exclusivamente utilitários nativos do Tailwind e componentes de `src/components/ui/`:**
   - Reaproveitar `Button`, `Dialog`, `Popover`, `Tabs`, `Badge`, `Collapsible`, `Tooltip`, `Switch`, `Input`, `Checkbox`, `Progress`, `Skeleton`, etc., sem criar CSS paralelo nem editar `globals.css`.

---

## 2. O que NÃO FAZER

1. **NUNCA adicionar CSS customizado ou `@keyframes` em `globals.css` / arquivos de tema para estilizar componentes:**
   - Proibido criar regras CSS/keyframes sob medida em `src/styles/` ou usar cores hardcoded (`#hex`, `rgb(...)`, `bg-slate-900`, `text-white`, `bg-zinc-*`) em componentes que precisam seguir os temas `tweakcn` / `shadcn` (light e dark).
2. **NUNCA sobrescrever variáveis CSS de tema (`--background`, `--foreground`, `--primary`, `--radius`, etc.) dentro de componentes ou em `globals.css`:**
   - As variáveis pertencem exclusivamente aos arquivos de tema (`tweakcn`) e devem ser consumidas, nunca redefinidas localmente.
3. **NUNCA quebrar consistência entre temas:**
   - Qualquer alteração visual deve funcionar de forma idêntica e legível em todos os temas instalados (claro e escuro), sem depender de regras CSS específicas para um tema isolado.
