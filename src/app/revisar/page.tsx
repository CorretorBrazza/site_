'use client';

import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  getReviewSession,
  ReviewSessionData,
  ReviewSessionResult,
  ReviewField,
  selectReviewCover,
  answerReviewQuestion,
  generateReviewPreview,
  PublishResult,
} from '@/lib/api';
import { useReviewAutosave } from './hooks/useReviewAutosave';
import { MAPA_CAMPO_PATCH, montarPatch } from './reviewPatch';
import { calcularPendencias, marcarCampoConfirmado, type Pendencias } from './reviewPendencias';
import { consumirTokenDoFragmento } from './reviewToken';
import { ReviewHeader } from './components/ReviewHeader';
import { ReviewGallery } from './components/ReviewGallery';
import { ReviewDataSection } from './components/ReviewDataSection';
import { ReviewQuestions } from './components/ReviewQuestions';
import { ReviewPreview } from './components/ReviewPreview';
import { ReviewPublishButton } from './components/ReviewPublishButton';
import {
  AlertTriangle,
  AlertCircle,
  Clock,
  Loader2,
  RefreshCw,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';

type EstadoTela = 'carregando' | 'invalido' | 'indisponivel' | 'pronto' | 'publicado';

/**
 * Painel de pendências.
 *
 * Não calcula nada: recebe o resultado de `calcularPendencias`, o mesmo que alimenta o cabeçalho.
 * Existiam duas contagens independentes e elas discordavam depois de uma edição; aqui as duas
 * vêm da mesma função, com a regra do backend.
 */
function PendenciasConfirmacao({ pendencias }: { pendencias: Pendencias }) {
  if (pendencias.total === 0) return null;

  return (
    <div className="bg-white border border-line rounded-3xl p-4 sm:p-5 shadow-sm space-y-2">
      <h3 className="text-xs font-extrabold text-ink">Antes de publicar</h3>
      <ul className="space-y-1.5 text-[11px] text-ink">
        {pendencias.semValor.length > 0 && (
          <li className="flex items-start gap-2">
            <AlertCircle className="w-3.5 h-3.5 text-gold mt-px shrink-0" />
            <span>
              <strong className="font-extrabold text-ink">{pendencias.semValor.length}</strong>{' '}
              campo(s) sem valor.
            </span>
          </li>
        )}
        {pendencias.aValidar.length > 0 && (
          <li className="flex items-start gap-2">
            <AlertCircle className="w-3.5 h-3.5 text-gold mt-px shrink-0" />
            <span>
              <strong className="font-extrabold text-ink">{pendencias.aValidar.length}</strong> campo(s) que a
              extração marcou para você conferir.
            </span>
          </li>
        )}
        {pendencias.emConflito.length > 0 && (
          <li className="flex items-start gap-2">
            <AlertCircle className="w-3.5 h-3.5 text-danger mt-px shrink-0" />
            <span>
              <strong className="font-extrabold text-ink">{pendencias.emConflito.length}</strong> campo(s) com
              versões divergentes entre as fontes.
            </span>
          </li>
        )}
        {pendencias.perguntas.length > 0 && (
          <li className="flex items-start gap-2">
            <AlertCircle className="w-3.5 h-3.5 text-muted mt-px shrink-0" />
            <span>
              <strong className="font-extrabold text-ink">
                {pendencias.perguntas.length}
              </strong>{' '}
              pergunta(s) ainda sem resposta.
            </span>
          </li>
        )}
      </ul>
      <p className="text-[11px] text-muted leading-snug">
        Você pode publicar mesmo assim — a confirmação na hora de publicar deixa isso explícito.
      </p>
    </div>
  );
}

export default function RevisarPage() {
  const tokenRef = useRef<string>('');
  const versionRef = useRef<number>(0);

  const [estado, setEstado] = useState<EstadoTela>('carregando');
  const [session, setSession] = useState<ReviewSessionData | null>(null);
  const [publishResult, setPublishResult] = useState<PublishResult | null>(null);
  const [isRefreshingPreview, setIsRefreshingPreview] = useState(false);
  const [erroPorCampo, setErroPorCampo] = useState<Record<string, string>>({});
  /** Perguntas com POST em voo: bloqueia duplo clique por pergunta. */
  const [perguntasEnviando, setPerguntasEnviando] = useState<Record<string, boolean>>({});
  const [perguntaErro, setPerguntaErro] = useState<string | null>(null);

  /**
   * Uma só conta para cabeçalho, painel "Antes de publicar" e modal de publicação.
   * Recalcula na edição e na resposta de pergunta, sem esperar recarga da sessão.
   */
  const pendencias = useMemo(
    () => calcularPendencias(session?.campos_identificados ?? [], session?.perguntas_dinamicas ?? []),
    [session?.campos_identificados, session?.perguntas_dinamicas],
  );

  // Hook de Autosave
  const {
    saveState,
    lastSavedAt,
    errorMessage: autosaveError,
    triggerAutosave,
    forceSaveNow,
    aplicarVersao,
    reconciliar,
  } = useReviewAutosave({
    tokenRef,
    versionRef,
    onVersionUpdate: (v) => {
      if (session) {
        setSession((prev) => (prev ? { ...prev, review_state_version: v } : null));
      }
    },
  });

  const carregarSessao = useCallback(async (token: string) => {
    setEstado('carregando');
    const res: ReviewSessionResult = await getReviewSession(token);

    if (res.kind === 'ok' && res.session) {
      setSession(res.session);
      versionRef.current = res.session.review_state_version;
      setEstado('pronto');
    } else if (res.kind === 'invalid') {
      setEstado('invalido');
    } else {
      setEstado('indisponivel');
    }
  }, []);

  useEffect(() => {
    // Limpa o fragmento na mesma chamada em que lê o token, antes de qualquer
    // requisição. Mesmo com token já em memória, a URL precisa ser limpa.
    const tokenDoFragmento = consumirTokenDoFragmento();
    const token = tokenRef.current || tokenDoFragmento;
    tokenRef.current = token;

    let ativo = true;

    if (!token) {
      setEstado('invalido');
      return;
    }

    (async () => {
      const res = await getReviewSession(token);
      if (!ativo) return;

      if (res.kind === 'ok' && res.session) {
        setSession(res.session);
        versionRef.current = res.session.review_state_version;
        setEstado('pronto');
      } else if (res.kind === 'invalid') {
        setEstado('invalido');
      } else {
        setEstado('indisponivel');
      }
    })();

    return () => {
      ativo = false;
    };
  }, []);

  const tentarNovamente = () => {
    const token = tokenRef.current;
    if (!token) {
      setEstado('invalido');
      return;
    }
    carregarSessao(token);
  };

  /**
   * Handler de Seleção de Capa
   *
   * Não passa pelo autosave, e essa é a parte que importa. A rota `/review/cover` grava o
   * `capa_index` ela mesma e não incrementa `review_state_version`; mandá-la também no autosave
   * duplicava a escrita e, pior, exigia um número de versão para uma operação que não consome
   * versão nenhuma. O risco real era o inverso: tratar a capa como se tivesse bumpado a versão,
   * avançando o contador local e fazendo o próximo autosave enviar um número que o servidor nunca
   * gravou — um 409 em cadeia.
   */
  const handleSelectCover = async (photoIndex: number) => {
    if (!session) return;
    setSession({ ...session, capa_index: photoIndex });

    const token = tokenRef.current;
    if (!token) return;

    const capaRes = await selectReviewCover(token, photoIndex);
    if (!capaRes.success) {
      // A capa não foi gravada; o avatar local mentiria. Volta ao que o servidor tem.
      setSession((prev) => (prev ? { ...prev, capa_index: capaRes.capa_index ?? prev.capa_index } : null));
    }
    // Nada a agendar: `setCover` já persistiu, e não houve bump de versão para incorporar.
  };

  /**
   * Handler de Edição de Campo
   *
   * Este é o ponto onde nascia o 400. A versão anterior montava o patch como `{ [campo]: valor }`,
   * com `campo` no vocabulário de leitura (`areaUtil`) e `valor` ainda como string do `input`. O
   * `ReviewPatchSchema` é estrito e usa o vocabulário de escrita (`caracteristicas.area_util`,
   * `numeroOuNulo`), então toda edição de área, preço ou condomínio era recusada com
   * "campo não editável pelo Link Dinâmico".
   *
   * A leitura local e a escrita usam mapas diferentes de propósito: `session.dados` é o objeto já
   * normalizado para exibição (`VINCULOS`), e o patch é o formato de gravação. Confundir os dois é
   * a origem do bug, então a conversão acontece aqui, num lugar só, e não em cada handler.
   */
  const handleUpdateField = (item: ReviewField, valor: unknown) => {
    if (!session) return;

    // `valoresAtuais` alimenta a seed de `vagas_cobertas`: o schema exige a chave em qualquer
    // objeto `caracteristicas`, e sem o valor vigente uma edição de `quartos` sobrescreveria a
    // descrição de cobertura com o padrão "Não informado".
    const resultado = montarPatch(item.campo, valor, item.rotulo, { valoresAtuais: session.dados });
    if (!resultado.ok) {
      setErroPorCampo((prev) => ({ ...prev, [item.campo]: resultado.erro }));
      return;
    }
    setErroPorCampo((prev) => {
      if (!(item.campo in prev)) return prev;
      const copia = { ...prev };
      delete copia[item.campo];
      return copia;
    });

    // Espelho local no vocabulário de leitura, com o valor já normalizado: se o corretor digitou
    // "350.000", o card passa a mostrar 350000 (formatado em pt-BR), e não a string digitada.
    //
    // O valor precisa ser lido pelo CAMINHO do patch, e não pelo primeiro objeto
    // encontrado em `resultado.dados`. Para todo campo dentro de `caracteristicas`
    // (quartos, suítes, banheiros, vagas, áreas) o patch é
    // `{ caracteristicas: { quartos: 3, vagas_cobertas: "..." } }` — pegar o
    // primeiro objeto devolvia o subobjeto inteiro, e o card renderizava
    // `String(obj)` = "[object Object]" até recarregar a página.
    const destino = MAPA_CAMPO_PATCH[item.campo];
    const dadosDoPatch = resultado.dados as Record<string, any>;
    const valorCanonico = destino && destino.caminho.length === 2
      ? dadosDoPatch?.[destino.caminho[0]]?.[destino.caminho[1]]
      : dadosDoPatch?.[destino?.caminho[0] ?? item.campo];
    const paraExibir = valorCanonico === null || valorCanonico === undefined ? '' : valorCanonico;
    const valorParaCampo = typeof valorCanonico === 'number'
      ? valorCanonico.toLocaleString('pt-BR')
      : valorCanonico === null || valorCanonico === undefined
        ? 'Não informado'
        : String(valorCanonico);

    setSession({
      ...session,
      dados: { ...session.dados, [item.campo]: paraExibir },
      // Espelho do que o backend faria na recarga: origem passa a CORRETOR e o campo sai da
      // fila de pendências agora, não só depois de F5.
      campos_identificados: marcarCampoConfirmado(
        session.campos_identificados,
        item.campo,
        valorParaCampo,
      ),
    });

    // O patch já vem no formato aceito: o autosave não sabe nada sobre nomes de campo.
    triggerAutosave(resultado.dados);

    // Se o corretor alterar o tipo do imóvel ou a transação, as perguntas dinâmicas
    // precisam ser recalculadas pelo backend para refletir o novo contexto.
    //
    // O reload precisa esperar o autosave terminar: com debounce de 1s e reload em
    // 1,2s, a sessão recarregada chegava antes de o POST voltar, o select exibia o
    // valor antigo e a versão local regredia — o autosave seguinte tomava 409.
    if (item.campo === 'tipoImovel' || item.campo === 'transacao') {
      const token = tokenRef.current;
      if (token) {
        setTimeout(async () => {
          try {
            await forceSaveNow();
          } catch {
            // Se o flush falhar, o reload ainda é útil para recalcular as perguntas.
          }
          await carregarSessao(token);
        }, 1200);
      }
    }
  };

  /**
   * Handler de Resposta de Pergunta Dinâmica
   *
   * `answerReviewQuestion` incrementa `review_state_version` no servidor e devolve a versão nova.
   * A versão anterior ignorava esse retorno, e daí vinha o deadlock: o cliente seguia com o número
   * antigo, o autosave seguinte tomava 409, e cada edição nova repetia o 409 com a mesma versão
   * velha. Aplicar o `version` aqui é o que fecha o circuito.
   */
  const handleAnswerQuestion = async (questionId: string, resposta: unknown) => {
    if (!session) return;
    // Duplo clique no "Confirmar" disparava dois POST /review/answer para a
    // mesma pergunta. Além do custo, o segundo podia chegar antes do primeiro e
    // sobrescrever a resposta otimista com a versão velha.
    if (perguntasEnviando[questionId]) return;

    setPerguntasEnviando((prev) => ({ ...prev, [questionId]: true }));
    setPerguntaErro(null);

    // Updater funcional: `session` é o snapshot do render. Duas respostas em
    // sequência (Q1 e Q2) partiam do mesmo snapshot e a segunda apagava a
    // primeira — a tela mostrava Q1 como "não respondida" de novo.
    setSession((prev) => (prev ? {
      ...prev,
      perguntas_dinamicas: prev.perguntas_dinamicas.map((q) =>
        q.id === questionId ? { ...q, respondida: true, resposta_atual: resposta } : q,
      ),
    } : prev));

    const token = tokenRef.current;
    if (!token) {
      setPerguntasEnviando((prev) => ({ ...prev, [questionId]: false }));
      return;
    }

    const respostaAnterior = session.perguntas_dinamicas.find((q) => q.id === questionId)?.resposta_atual;

    try {
      const respostaRes = await answerReviewQuestion(token, questionId, resposta);

      // O servidor é a autoridade da versão, mesmo quando a resposta foi recusada: se ele bumpou,
      // o número novo precisa ser adotado antes da próxima escrita.
      if (typeof respostaRes.version === 'number') {
        aplicarVersao(respostaRes.version);
      }

      if (!respostaRes.success) {
        // Desfaz o "respondida" otimista: a tela mentiria sobre uma resposta que não foi gravada.
        setSession((prev) =>
          prev
            ? {
                ...prev,
                perguntas_dinamicas: prev.perguntas_dinamicas.map((q) =>
                  q.id === questionId ? { ...q, respondida: false, resposta_atual: respostaAnterior } : q,
                ),
              }
            : null,
        );
        setPerguntaErro(respostaRes.error || 'Não foi possível salvar a resposta. Tente novamente.');
        return;
      }

      // Libera o botão da pergunta assim que a resposta foi gravada, sem travar
      // esperando a regeneração da prévia em redes móveis lentas.
      setPerguntasEnviando((prev) => ({ ...prev, [questionId]: false }));

      // Recarregar prévia silenciosamente após responder pergunta
      const previewRes = await generateReviewPreview(token);
      if (previewRes.success && previewRes.preview) {
        setSession((prev) => (prev ? { ...prev, preview: previewRes.preview! } : null));
      }
    } catch {
      setSession((prev) =>
        prev
          ? {
              ...prev,
              perguntas_dinamicas: prev.perguntas_dinamicas.map((q) =>
                q.id === questionId ? { ...q, respondida: false, resposta_atual: respostaAnterior } : q,
              ),
            }
          : null,
      );
      setPerguntaErro('Falha de conexão ao salvar a resposta. Tente novamente.');
    } finally {
      setPerguntasEnviando((prev) => ({ ...prev, [questionId]: false }));
    }
  };

  // Handler de Atualização Manual de Prévia
  const handleRefreshPreview = async () => {
    const token = tokenRef.current;
    if (!token) return;

    setIsRefreshingPreview(true);
    await forceSaveNow();

    const res = await generateReviewPreview(token);
    setIsRefreshingPreview(false);

    if (res.success && res.preview) {
      setSession((prev) => (prev ? { ...prev, preview: res.preview! } : null));
    }
  };

  /**
   * Recarrega a sessão e reconcilia a pendência, em vez de descartar a edição em curso.
   *
   * Descartar seria mais simples: `reiniciar` zera a fila e o corretor perde o que acabou de
   * digitar. Reconciliar adota a versão nova e reenvia. Se a sessão recarregada já tiver o mesmo
   * valor que o corretor digitou — porque outra pessoa salvou exatamente isso — não há o que
   * reenviar, e o painel pode fechar honestamente.
   */
  const handleResolverConflito = async () => {
    const token = tokenRef.current;
    if (!token) return;

    setEstado('carregando');
    const res = await getReviewSession(token);

    if (res.kind !== 'ok' || !res.session) {
      setEstado('indisponivel');
      return;
    }

    setSession(res.session);
    versionRef.current = res.session.review_state_version;
    reconciliar(res.session.review_state_version);
    setEstado('pronto');
  };

  // Handler de Sucesso na Publicação
  const handlePublishSuccess = (result: PublishResult) => {
    setPublishResult(result);
    setEstado('publicado');
  };

  // ==========================================
  // ESTADO: CARREGANDO
  // ==========================================
  if (estado === 'carregando') {
    return (
      <div className="min-h-screen bg-paper text-ink flex items-center justify-center p-6">
        <div className="text-center space-y-4 max-w-xs">
          <div className="w-16 h-16 bg-brand-900/5 border border-brand-700/30 rounded-3xl flex items-center justify-center mx-auto text-brand-800 shadow-sm">
            <Loader2 className="w-8 h-8 animate-spin" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-extrabold text-brand-900">Abrindo seu anúncio...</h2>
            <p className="text-xs text-muted font-medium">Carregando dados, fotos e perguntas inteligentes.</p>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // ESTADO: LINK INVÁLIDO
  // ==========================================
  if (estado === 'invalido') {
    return (
      <div className="min-h-screen bg-paper text-ink flex items-center justify-center p-6">
        <div className="bg-white border border-danger/30 rounded-3xl p-8 text-center shadow-xl space-y-5 max-w-md w-full">
          <div className="w-16 h-16 bg-danger/10 rounded-2xl flex items-center justify-center mx-auto text-danger border border-danger/30">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-black text-brand-900">Link indisponível ou expirado</h1>
            <p className="text-xs text-ink leading-relaxed">
              Este Link Dinâmico não está mais ativo. Ele pode ter sido publicado, ter expirado ou sido substituído por uma versão mais recente.
            </p>
          </div>
          <div className="pt-2">
            <Link
              href="/"
              className="w-full inline-flex items-center justify-center px-6 py-3.5 bg-brand-900 hover:bg-brand-800 text-white rounded-2xl text-xs font-black uppercase tracking-wider shadow-md transition-colors"
            >
              Ir para a Página Inicial
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // ESTADO: INDISPONÍVEL / RETRY
  // ==========================================
  if (estado === 'indisponivel') {
    return (
      <div className="min-h-screen bg-paper text-ink flex items-center justify-center p-6">
        <div className="bg-white border border-gold/30 rounded-3xl p-8 text-center shadow-xl space-y-5 max-w-md w-full">
          <div className="w-16 h-16 bg-gold/10 rounded-2xl flex items-center justify-center mx-auto text-gold border border-gold/30">
            <Clock className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-black text-brand-900">Instabilidade temporária</h1>
            <p className="text-xs text-ink leading-relaxed">
              Não conseguimos conectar com o servidor neste instante. Seu link continua 100% válido.
            </p>
          </div>
          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={tentarNovamente}
              className="flex-1 inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-brand-900 hover:bg-brand-800 text-white rounded-2xl text-xs font-black uppercase tracking-wider shadow-md transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Tentar novamente</span>
            </button>
            <Link
              href="/"
              className="inline-flex items-center justify-center px-6 py-3.5 border border-line text-ink rounded-2xl text-xs font-black uppercase tracking-wider hover:bg-paper transition-colors"
            >
              Voltar
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // ESTADO: PUBLICADO COM SUCESSO
  // ==========================================
  if (estado === 'publicado' && publishResult) {
    return (
      <div className="min-h-screen bg-paper text-ink flex items-center justify-center p-4 sm:p-6">
        <div className="bg-white border border-success/30 rounded-3xl p-6 sm:p-8 text-center shadow-2xl space-y-6 max-w-lg w-full animate-in fade-in zoom-in-95 duration-300">
          <div className="w-20 h-20 bg-success/10 rounded-3xl flex items-center justify-center mx-auto text-success border border-success/30 shadow-inner">
            <CheckCircle2 className="w-10 h-10" />
          </div>

          <div className="space-y-2">
            <span className="bg-success/10 text-success text-xs font-black px-3 py-1 rounded-xl uppercase tracking-wider">
              REF: {publishResult.referencia}
            </span>
            <h1 className="text-2xl font-black text-brand-900 tracking-tight">
              Anúncio Publicado com Sucesso!
            </h1>
            <p className="text-xs text-ink leading-relaxed max-w-sm mx-auto">
              Seu imóvel já está ativo no portal. A prévia do Media Kit está pronta; a versão
              completa está sendo gerada e ficará disponível no painel em instantes. 1 crédito foi
              debitado.
            </p>
          </div>

          <div className="p-4 bg-paper border border-line rounded-2xl text-left space-y-2 text-xs">
            <div className="flex justify-between items-center text-ink">
              <span className="font-semibold">Saldo restante:</span>
              <span className="font-extrabold text-brand-900">{publishResult.saldo_restante} crédito(s)</span>
            </div>
            <div className="flex justify-between items-center text-ink">
              <span className="font-semibold">Status:</span>
              <span className="font-bold text-success">ATIVO NO PORTAL</span>
            </div>
          </div>

          <div className="flex flex-col gap-3 pt-2">
            <Link
              href="/dashboard"
              className="w-full inline-flex items-center justify-center gap-2 py-4 px-6 bg-brand-900 hover:bg-brand-800 text-white rounded-2xl text-sm font-extrabold shadow-lg shadow-brand-900/20/30 transition-all active:scale-98"
            >
              <span>Acessar Painel do Corretor</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/"
              className="w-full inline-flex items-center justify-center py-3 px-6 border border-line text-ink hover:text-brand-900 rounded-2xl text-xs font-bold transition-colors"
            >
              Ir para a Página Inicial
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // ESTADO: PRONTO (EXPERIÊNCIA COMPLETA)
  // ==========================================
  if (!session) return null;

  return (
    <div className="min-h-screen bg-paper text-brand-900 py-6 px-3 sm:px-6">
      <main className="max-w-2xl mx-auto space-y-5 pb-16">
        {/* Painel de conflito. Aparece acima de tudo e não some sozinho: a retentativa automática
            é no máximo uma, e se ela falhar o caminho é o corretor recarregar. Um 409 silencioso
            deixaria a tela "salvando" para sempre. */}
        {saveState === 'conflict' && (
          <div className="bg-gold/10 border border-gold/50 rounded-3xl p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-gold shrink-0 mt-0.5" />
              <div className="space-y-1 flex-1">
                <h2 className="text-sm font-extrabold text-gold">
                  Este anúncio mudou em outro lugar
                </h2>
                <p className="text-[11px] text-gold leading-relaxed">
                  {autosaveError ||
                    'Outra pessoa editou este anúncio enquanto você trabalhava. Recarregue para pegar a versão mais recente — o que você já digitou será reenviado automaticamente.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleResolverConflito}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-gold hover:bg-gold text-white rounded-2xl text-[11px] font-black uppercase tracking-wider shadow-sm transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Recarregar e reaplicar</span>
            </button>
          </div>
        )}

        {/* 1. CABEÇALHO */}
        <ReviewHeader
          referencia={session.referencia}
          status={session.status}
          completude={session.completude}
          camposPendentes={pendencias.itens}
          saveState={saveState}
          lastSavedAt={lastSavedAt}
          errorMessage={autosaveError}
        />

        {/* 2. GALERIA DE FOTOS */}
        <ReviewGallery
          fotos={session.fotos}
          capaIndex={session.capa_index}
          capaSugeridaIa={session.capa_sugerida_ia}
          onSelectCover={handleSelectCover}
        />

        {/* 3. PERGUNTAS DINÂMICAS INTELIGENTES */}
        <ReviewQuestions
          perguntas={session.perguntas_dinamicas}
          onAnswerQuestion={handleAnswerQuestion}
          disabled={perguntasEnviando}
          errorMessage={perguntaErro}
        />

        {/* 4. DADOS IDENTIFICADOS E EDITOR COMPLETO */}
        <ReviewDataSection
          campos={session.campos_identificados}
          dados={session.dados}
          onUpdateField={handleUpdateField}
          erroPorCampo={erroPorCampo}
        />

        {/* Mesma conta do cabeçalho: edição e resposta de pergunta atualizam os dois juntos. */}
        <PendenciasConfirmacao pendencias={pendencias} />

        {/* 5. PRÉVIA VIVA DO MEDIA KIT */}
        <ReviewPreview
          preview={session.preview}
          onRefreshPreview={handleRefreshPreview}
          isRefreshing={isRefreshingPreview}
        />

        {/* 6. BOTÃO DE AÇÃO FINAL: APROVAR E PUBLICAR */}
        <ReviewPublishButton
          tokenRef={tokenRef}
          referencia={session.referencia}
          pendencias={pendencias}
          onSuccess={handlePublishSuccess}
        />
      </main>
    </div>
  );
}
