import {
  LicenseActivationFailureReason,
  LicenseRefreshOutcome,
  LicensingStatusStateViewModel,
} from '@/view-models'

export function getLicenseStateLabel(
  state: LicensingStatusStateViewModel,
): string {
  switch (state) {
    case 'active':
      return 'Plus Ativo'
    case 'expired':
      return 'Expirada'
    case 'revoked':
      return 'Revogada'
    case 'clock_invalid':
      return 'Data incorreta'
    case 'inactive':
      return 'Plano Gratuito'
  }
}

/** Explica por que uma licença salva não está liberando o Plus. */
export function getLicenseStateMessage(
  state: LicensingStatusStateViewModel,
): string {
  switch (state) {
    case 'active':
      return 'O Rastro Plus está ativo neste computador.'
    case 'expired':
      return 'O prazo de uso do Plus terminou. A chave continua salva: confira a assinatura e sincronize.'
    case 'revoked':
      return 'A autorização salva não vale para este computador. Sincronize ou ative a chave novamente.'
    case 'clock_invalid':
      return 'Confira a data e a hora do computador. Depois de corrigir, sincronize a licença.'
    case 'inactive':
      return 'Nenhuma licença do Rastro Plus está salva neste computador.'
  }
}

export function getLicenseRefreshMessage(
  outcome: LicenseRefreshOutcome,
): string {
  switch (outcome) {
    case 'renewed':
      return 'Licença sincronizada com o servidor.'
    case 'offline':
      return 'Não foi possível conectar ao servidor do Rastro. A licença salva foi mantida. Sincronize novamente quando houver conexão.'
    case 'unavailable':
      return 'O servidor não confirmou a licença agora. A licença salva foi mantida. Tente novamente em alguns minutos.'
    case 'expired':
      return 'O período da assinatura terminou. A chave continua salva: confira o pagamento e sincronize novamente.'
    case 'revoked':
      return 'Esta licença foi cancelada, e a chave foi removida deste computador.'
    case 'key_not_recognized':
      return 'O servidor não reconhece mais esta chave, e ela foi removida deste computador. Recupere a chave atual pelo site.'
    case 'device_removed':
      return 'Este computador foi desconectado da licença, que vale para até 2 dispositivos. Ative a chave novamente para usar o Plus aqui.'
  }
}

/** O código original acompanha as falhas que a pessoa não resolve sozinha. */
export function getLicenseActivationFailureMessage(
  reason: LicenseActivationFailureReason,
  code: string,
): string {
  switch (reason) {
    case 'offline':
      return 'Não foi possível conectar ao servidor do Rastro. Verifique a conexão e tente novamente.'
    case 'unavailable':
      return `O servidor não confirmou a ativação agora. Tente novamente em alguns minutos. Código: ${code}`
    case 'expired':
      return 'O período da assinatura desta chave terminou. Confira o pagamento no site e tente novamente.'
    case 'revoked':
      return 'Esta licença foi cancelada e não pode mais ser ativada.'
    case 'key_not_recognized':
      return 'Chave não reconhecida. Confira se copiou a chave inteira ou recupere a chave atual pelo site.'
    case 'device_removed':
      return 'Este computador foi desconectado da licença. Tente ativar a chave novamente.'
    case 'invalid_key':
      return 'O formato da chave é inválido. Copie a chave completa recebida por e-mail.'
    case 'invalid_authorization':
      return `A licença recebida não pôde ser validada neste computador. Atualize o Rastro e tente novamente. Código: ${code}`
    case 'local_storage':
      return `Não foi possível ler ou salvar a licença neste computador. Tente novamente. Código: ${code}`
  }
}
