/**
 * Fonte única de pendências da tela de revisão.
 *
 * Antes existiam duas contagens: `campos_pendentes`, calculada uma vez pelo backend e passada
 * direto ao cabeçalho, e a lista "Antes de publicar", recalculada no front com regras diferentes.
 * Depois de uma edição as duas discordavam — o corretor via "Salvo" e o aviso de pendência
 * continuava na tela.
 *
 * A regra aqui reproduz `buildCamposPendentes` de `review-session.service.ts`: campo pendente é
 * campo sem valor (`formatarValor` devolve "Não informado") ou com origem `A_VALIDAR` /
 * `CONFLITANTE`; pergunta pendente é pergunta obrigatória ainda não respondida. Nada mais entra
 * na conta. Assim o que o cabeçalho mostra e o que o painel "Antes de publicar" mostra são o
 * mesmo número, e ambos reagem à edição local exatamente como reagiriam a uma recarga.
 */

import type { DynamicQuestion, ReviewField } from '@/lib/api';

export interface Pendencias {
  /** Rótulos na ordem em que o backend os produziria: campos e depois perguntas. */
  itens: string[];
  /** Campos sem valor, qualquer que seja a origem. */
  semValor: ReviewField[];
  /** Campos que a extração marcou para conferir. */
  aValidar: ReviewField[];
  /** Campos com versões divergentes entre fontes. */
  emConflito: ReviewField[];
  /** Campos que entram na conta — união sem duplicata dos três grupos acima. */
  campos: ReviewField[];
  /** Perguntas obrigatórias ainda não respondidas. */
  perguntas: DynamicQuestion[];
  total: number;
}

/**
 * `formatarValor` do backend devolve exatamente "Não informado" quando não há valor publicável,
 * e `buildCamposPendentes` compara com essa string literal. Espelhar a comparação — sem "n/d",
 * sem "-", sem lowercase — evita inventar no front uma pendência que o backend não tem.
 */
export function valorEhInformado(valor: unknown): boolean {
  if (valor === null || valor === undefined || valor === '') return false;
  return valor !== 'Não informado';
}

export function calcularPendencias(
  campos: readonly ReviewField[],
  perguntas: readonly DynamicQuestion[],
): Pendencias {
  const semValor: ReviewField[] = [];
  const aValidar: ReviewField[] = [];
  const emConflito: ReviewField[] = [];
  const vistos = new Set<string>();
  const camposPendentes: ReviewField[] = [];

  const adicionar = (campo: ReviewField) => {
    if (vistos.has(campo.campo)) return;
    vistos.add(campo.campo);
    camposPendentes.push(campo);
  };

  for (const campo of campos) {
    const sem = !valorEhInformado(campo.valor);
    const conferir = campo.origem === 'A_VALIDAR';
    const conflito = campo.origem === 'CONFLITANTE';

    if (sem) semValor.push(campo);
    if (conferir) aValidar.push(campo);
    if (conflito) emConflito.push(campo);
    if (sem || conferir || conflito) adicionar(campo);
  }

  // Dedup por `id`: o backend pode devolver a mesma pergunta mais de uma vez
  // (ex.: pistas visuais + pergunta de tipo/transação com o mesmo campo). Sem
  // isto a contagem de pendências fica inflada e o cabeçalho/modal mostram
  // pendências duplicadas.
  const idsVistos = new Set<string>();
  const perguntasPendentes = perguntas.filter((q) => {
    if (q.respondida || !q.obrigatoria) return false;
    const id = String(q.id || '');
    if (!id || idsVistos.has(id)) return false;
    idsVistos.add(id);
    return true;
  });

  return {
    itens: [
      ...camposPendentes.map((c) => c.rotulo),
      ...perguntasPendentes.map((q) => q.pergunta),
    ],
    semValor,
    aValidar,
    emConflito,
    campos: camposPendentes,
    perguntas: perguntasPendentes,
    total: camposPendentes.length + perguntasPendentes.length,
  };
}

/**
 * Espelho de `buildCamposIdentificados` depois que o corretor salva um campo.
 *
 * O backend passa a origem para `CORRETOR`, adota `confianca` 1 e marca `confirmado` quando há
 * valor. Sem este espelho a tela só descobriria isso após recarregar — exatamente a divergência
 * que este módulo existe para eliminar.
 */
export function marcarCampoConfirmado(
  campos: readonly ReviewField[],
  campo: string,
  valorParaExibir: unknown,
): ReviewField[] {
  return campos.map((item) =>
    item.campo === campo
      ? {
          ...item,
          valor: valorEhInformado(valorParaExibir) ? valorParaExibir : 'Não informado',
          origem: 'CORRETOR',
          confianca: 1,
          confirmado: valorEhInformado(valorParaExibir),
        }
      : item,
  );
}
