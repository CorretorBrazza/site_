'use client';

import React, { useState } from 'react';
import { DynamicQuestion } from '@/lib/api';
import { HelpCircle, CheckCircle2, ChevronRight, AlertCircle } from 'lucide-react';

interface ReviewQuestionsProps {
  perguntas: DynamicQuestion[];
  onAnswerQuestion: (questionId: string, resposta: unknown) => void;
  /**
   * `true` desabilita tudo; um mapa desabilita por pergunta.
   *
   * O mapa é o que impede o duplo clique de disparar dois POST /review/answer
   * para a mesma pergunta sem travar as outras.
   */
  disabled?: boolean | Record<string, boolean>;
  errorMessage?: string | null;
}

export function ReviewQuestions({
  perguntas,
  onAnswerQuestion,
  disabled = false,
  errorMessage = null,
}: ReviewQuestionsProps) {
  const [selectedInputs, setSelectedInputs] = useState<Record<string, any>>({});
  const [multiSelected, setMultiSelected] = useState<Record<string, string[]>>({});
  const [inputErrors, setInputErrors] = useState<Record<string, string>>({});

  const bloqueada = (questionId: string): boolean => (
    typeof disabled === 'boolean' ? disabled : Boolean(disabled?.[questionId])
  );

  if (!perguntas || perguntas.length === 0) {
    return null;
  }

  const todasPendentes = perguntas.filter((p) => !p.respondida);

  /**
   * Dedup robusto de perguntas. O backend pode devolver a mesma pergunta com
   * textos ligeiramente diferentes (acentuação, parênteses, espaços) ou com o
   * mesmo `id` vindo de fontes distintas (perguntas visuais + perguntas de
   * tipo/transação). Dedupamos primeiro pelo `id` (único por pergunta gerada),
   * depois pelo `campo` (identificador estável do dado), e por último pelo texto
   * normalizado — para cobrir qualquer caso que escape aos dois primeiros.
   */
  const idsVistos = new Set<string>();
  const camposVistos = new Set<string>();
  const textosVistos = new Set<string>();
  const pendentes = todasPendentes.filter((p) => {
    const id = String(p.id || '');
    const campo = String(p.campo || '');
    const chaveTexto = String(p.pergunta || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (id && idsVistos.has(id)) return false;
    if (campo && camposVistos.has(campo)) return false;
    if (chaveTexto && textosVistos.has(chaveTexto)) return false;

    if (id) idsVistos.add(id);
    if (campo) camposVistos.add(campo);
    if (chaveTexto) textosVistos.add(chaveTexto);
    return true;
  });
  const respondidasCount = perguntas.length - todasPendentes.length;

  const handleBotoesClick = (q: DynamicQuestion, opcao: string) => {
    onAnswerQuestion(q.id, opcao);
  };

  const handleMultiToggle = (qId: string, opcao: string) => {
    const current = multiSelected[qId] || [];
    const updated = current.includes(opcao)
      ? current.filter((item) => item !== opcao)
      : [...current, opcao];

    setMultiSelected({ ...multiSelected, [qId]: updated });
  };

  const handleMultiSubmit = (qId: string) => {
    const selected = multiSelected[qId] || [];
    onAnswerQuestion(qId, selected.length > 0 ? selected : 'Não informado');
  };

  const handleInputChange = (qId: string, value: any) => {
    setSelectedInputs({ ...selectedInputs, [qId]: value });
    if (inputErrors[qId]) {
      setInputErrors((prev) => ({ ...prev, [qId]: '' }));
    }
  };

  const handleInputSubmit = (qId: string) => {
    const val = selectedInputs[qId];
    const texto = val === undefined || val === null ? '' : String(val).trim();
    if (!texto) {
      setInputErrors((prev) => ({
        ...prev,
        [qId]: 'Digite uma resposta ou toque em "Não informado".',
      }));
      return;
    }
    setInputErrors((prev) => ({ ...prev, [qId]: '' }));
    onAnswerQuestion(qId, typeof val === 'string' ? texto : val);
  };

  return (
    <div className="bg-white border border-line rounded-3xl p-5 sm:p-6 shadow-sm space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-extrabold text-brand-900 flex items-center gap-2">
          <HelpCircle className="w-5 h-5 text-brand-800" />
          <span>Perguntas Inteligentes sobre o Imóvel</span>
        </h2>
        <span className="text-xs font-bold text-muted">
          {respondidasCount} de {perguntas.length} respondidas
        </span>
      </div>

      {errorMessage && (
        <div className="bg-danger/10 border border-danger/30 text-danger text-xs font-bold rounded-xl px-3.5 py-2.5 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {pendentes.length === 0 ? (
        <div className="bg-success/10 border border-success/30 rounded-2xl p-4 text-center space-y-1">
          <CheckCircle2 className="w-6 h-6 text-success mx-auto" />
          <p className="text-xs font-bold text-success">Todas as perguntas principais foram respondidas!</p>
          <p className="text-[11px] text-success">Seu anúncio está pronto e detalhado com máxima precisão.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {pendentes.map((q, idx) => (
            <div
              key={q.id}
              className={`p-4 sm:p-5 rounded-2xl border transition-all ${
                q.critica
                  ? 'border-gold/50 bg-gold/10/30'
                  : 'border-line bg-paper/50'
              }`}
            >
              <div className="flex items-start justify-between gap-2 mb-3">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="bg-brand-900/5 text-brand-800 text-[10px] font-black px-2 py-0.5 rounded-full">
                      Pergunta #{idx + 1}
                    </span>
                    {q.obrigatoria && (
                      <span className="bg-danger/10 text-danger text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-0.5">
                        <AlertCircle className="w-2.5 h-2.5" /> Obrigatória
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-extrabold text-brand-900 leading-snug">
                    {q.pergunta}
                  </h3>
                  {q.ajuda && <p className="text-[11px] text-muted mt-0.5">{q.ajuda}</p>}
                </div>
              </div>

              {/* TIPO: BOTÕES */}
              {q.tipo === 'botoes' && q.opcoes && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
                  {q.opcoes.map((opcao) => (
                    <button
                      key={opcao}
                      type="button"
                      disabled={bloqueada(q.id)}
                      onClick={() => handleBotoesClick(q, opcao)}
                      className="w-full py-3 px-4 min-h-[48px] bg-white border border-line hover:border-brand-700 hover:bg-brand-900/5 text-ink font-bold text-xs rounded-xl text-left flex items-center justify-between shadow-sm transition-all active:scale-98"
                    >
                      <span>{opcao}</span>
                      <ChevronRight className="w-4 h-4 text-muted shrink-0" />
                    </button>
                  ))}
                </div>
              )}

              {/* TIPO: SELEÇÃO MÚLTIPLA */}
              {q.tipo === 'selecao_multipla' && q.opcoes && (
                <div className="space-y-3 mt-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {q.opcoes.map((opcao) => {
                      const isChecked = (multiSelected[q.id] || []).includes(opcao);
                      return (
                        <button
                          key={opcao}
                          type="button"
                          disabled={bloqueada(q.id)}
                          onClick={() => handleMultiToggle(q.id, opcao)}
                          className={`w-full py-2.5 px-3.5 min-h-[44px] border text-xs font-bold rounded-xl text-left flex items-center justify-between transition-all ${
                            isChecked
                              ? 'bg-brand-900/5 border-brand-700 text-brand-800'
                              : 'bg-white border-line text-ink hover:border-line'
                          }`}
                        >
                          <span>{opcao}</span>
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center border ${
                              isChecked ? 'bg-brand-900 border-brand-700 text-white' : 'border-line bg-white'
                            }`}
                          >
                            {isChecked && '✓'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={bloqueada(q.id)}
                      onClick={() => onAnswerQuestion(q.id, 'Não informado')}
                      className="text-xs text-muted font-bold px-3 py-2 rounded-lg hover:bg-line"
                    >
                      Pular por enquanto
                    </button>
                    <button
                      type="button"
                      disabled={bloqueada(q.id)}
                      onClick={() => handleMultiSubmit(q.id)}
                      className="bg-brand-900 text-white text-xs font-bold px-4 py-2 rounded-xl shadow hover:bg-brand-800"
                    >
                      Confirmar Seleção
                    </button>
                  </div>
                </div>
              )}

              {/* TIPO: NÚMERO / MOEDA / TEXTO / FALLBACK (evita card sem ação se tipo/opções vierem inesperados) */}
              {(q.tipo === 'numero' ||
                q.tipo === 'moeda' ||
                q.tipo === 'texto' ||
                ((q.tipo !== 'botoes' && q.tipo !== 'selecao_multipla') || !q.opcoes?.length)) && (
                <div className="mt-3 space-y-1.5">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type={q.tipo === 'numero' ? 'number' : 'text'}
                      inputMode={
                        q.tipo === 'numero'
                          ? 'numeric'
                          : q.tipo === 'moeda'
                          ? 'decimal'
                          : 'text'
                      }
                      placeholder={
                        q.tipo === 'moeda'
                          ? 'Ex: R$ 350.000 ou 2.500'
                          : q.tipo === 'numero'
                          ? 'Ex: 65'
                          : 'Digite a resposta...'
                      }
                      value={selectedInputs[q.id] ?? ''}
                      onChange={(e) => handleInputChange(q.id, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleInputSubmit(q.id);
                      }}
                      className="flex-1 text-xs font-bold text-brand-900 border border-line rounded-xl px-3.5 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-brand-700/30"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={bloqueada(q.id)}
                        onClick={() => onAnswerQuestion(q.id, 'Não informado')}
                        className="text-xs text-muted font-bold px-3 py-2.5 rounded-xl hover:bg-paper"
                      >
                        Não informado
                      </button>
                      <button
                        type="button"
                        disabled={bloqueada(q.id)}
                        onClick={() => handleInputSubmit(q.id)}
                        className="bg-brand-900 text-white text-xs font-bold px-5 py-2.5 min-h-[44px] rounded-xl shadow hover:bg-brand-800 active:scale-98"
                      >
                        Salvar
                      </button>
                    </div>
                  </div>
                  {inputErrors[q.id] && (
                    <p className="text-[11px] font-bold text-danger">{inputErrors[q.id]}</p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
