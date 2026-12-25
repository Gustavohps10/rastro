import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import {
  AgentResponseMarkdownContent,
  splitMarkdownSections,
} from './agent-markdown'

describe('splitMarkdownSections', () => {
  it('separa cabeçalhos H2 em seções copiáveis preservando intro e ignorando blocos de código', () => {
    const markdown = [
      'Resumo rápido do dia.',
      '',
      '## Ontem',
      '- Fechou card #123',
      '',
      '## Hoje',
      '```md',
      '## Heading dentro de código não deve quebrar',
      '```',
      '- Revisão do MR',
      '',
      '## Bloqueios',
      'Sem bloqueios.',
    ].join('\n')

    const parsed = splitMarkdownSections(markdown)

    expect(parsed.intro).toBe('Resumo rápido do dia.')
    expect(parsed.sections).toHaveLength(3)
    expect(parsed.sections[0]?.title).toBe('Ontem')
    expect(parsed.sections[0]?.body).toBe('- Fechou card #123')
    expect(parsed.sections[1]?.title).toBe('Hoje')
    expect(parsed.sections[1]?.body).toContain(
      '## Heading dentro de código não deve quebrar',
    )
    expect(parsed.sections[2]?.title).toBe('Bloqueios')
    expect(parsed.sections[2]?.rawMarkdown).toBe(
      '## Bloqueios\n\nSem bloqueios.',
    )
  })
})

describe('AgentResponseMarkdownContent', () => {
  it('renderiza botões de copiar por seção quando há headings H2', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, {
      clipboard: { writeText },
    })

    const markdown =
      '## Feito hoje\n- Deploy em produção\n\n## Próximos passos\n- Validar logs'
    render(<AgentResponseMarkdownContent markdown={markdown} />)

    expect(screen.getByText('Feito hoje')).toBeInTheDocument()
    expect(screen.getByText('Próximos passos')).toBeInTheDocument()

    const copyBtn = screen.getByRole('button', {
      name: 'Copiar seção Feito hoje',
    })
    fireEvent.click(copyBtn)

    expect(writeText).toHaveBeenCalledWith(
      '## Feito hoje\n\n- Deploy em produção',
    )
    expect(await screen.findByText('Copiado')).toBeInTheDocument()
  })

  it('mantém renderização direta quando não existem seções H2', () => {
    render(
      <AgentResponseMarkdownContent markdown="Daily de validação concluída." />,
    )

    expect(
      screen.getByText('Daily de validação concluída.'),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Copiar seção/ }),
    ).not.toBeInTheDocument()
  })
})
