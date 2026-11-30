'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { PublishResult, publishReview } from '@/lib/api';
import type { Pendencias } from '../reviewPendencias';
import { Send, AlertTriangle, Loader2, CheckCircle2, CreditCard } from 'lucide-react';

interface ReviewPublishButtonProps {
  tokenRef: React.MutableRefObject<string>;
  referencia: string;
  /** Pendências vivas, calculadas pela mesma função do cabeçalho e do painel. */
  pendencias: Pendencias;
  onSuccess: (result: PublishResult) => void;
  disabled?: boolean;
}

export function ReviewPublishButton({
  tokenRef,
  referencia,
  pendencias,
  onSuccess,
  disabled = false,
}: ReviewPublishButtonProps) {
  const [showModal, setShowModal] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  /**
   * A confirmação vale para a lista exibida, não para um clique solto. Se as pendências mudarem
   * (autosave, resposta de pergunta, recarga), a assinatura muda e o corretor precisa reler.
   */
  const [ackAssinatura, setAckAssinatura] = useState<string | null>(null);
  const assinaturaPendencias = pendencias.itens.join('\n');
  const ackAtual = ackAssinatura === assinaturaPendencias;

  // Chave de idempotência única por tentativa para prevenir cobrança duplicada
  const [idempotencyKey] = useState(() => `pub_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`);

  const handleOpenConfirm = () => {
    setErrorMessage(null);
    setErrorCode(null);
    setAckAssinatura(null);
    setShowModal(true);
  };

  // O backend permite publicar com pendências e registra o aviso. A tela não finge que há
  // bloqueio: ela exige que o corretor leia a lista e confirme antes de debitar o crédito.
  const podePublicar = pendencias.total === 0 || ackAtual;

  const handleConfirmPublish = async () => {
    const token = tokenRef.current;
    if (!token || isPublishing) return;

    setIsPublishing(true);
    setErrorMessage(null);
    setErrorCode(null);

    const res = await publishReview(token, idempotencyKey);

    setIsPublishing(false);

    if (res.success && res.result) {
      setShowModal(false);
      onSuccess(res.result);
    } else {
      setErrorMessage(res.error || 'Não foi possível publicar o anúncio. Tente novamente.');
      setErrorCode(res.code || null);
    }
  };

  return (
    <>
      {/* Botão Principal no rodapé da página */}
      <div className="sticky bottom-4 z-40 bg-white/90 backdrop-blur-md border border-line rounded-3xl p-4 shadow-xl">
        <button
          type="button"
          disabled={disabled || isPublishing}
          onClick={handleOpenConfirm}
          className="w-full min-h-[56px] py-4 px-6 bg-success hover:bg-success active:scale-98 text-white text-base font-extrabold rounded-2xl flex items-center justify-center gap-3 shadow-lg shadow-success/20/30 transition-all disabled:opacity-50 disabled:pointer-events-none"
        >
          <Send className="w-5 h-5 text-success" />
          <span>Aprovar e publicar anúncio</span>
        </button>
        {pendencias.total > 0 && (
          <p className="text-center text-[11px] text-gold font-bold pt-1">
            {pendencias.total} {pendencias.total === 1 ? 'pendência' : 'pendências'} — você confirmará na publicação
          </p>
        )}
      </div>

      {/* Modal de Confirmação */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-line rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-200">
            <div className="w-14 h-14 bg-success/10 rounded-2xl flex items-center justify-center mx-auto text-success border border-success/30">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div className="text-center space-y-2">
              <h3 className="text-lg font-black text-brand-900">
                Confirmar Publicação
              </h3>
              <p className="text-xs text-ink leading-relaxed">
                Você está prestes a publicar este anúncio (<strong className="text-brand-900 font-bold">{referencia}</strong>). Será utilizado <strong>1 crédito</strong> do seu saldo.
              </p>
            </div>

            {pendencias.total > 0 && (
              <div className="p-4 bg-gold/10 border border-gold/40 rounded-2xl text-left space-y-2">
                <p className="text-xs font-extrabold text-gold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />
                  {pendencias.total} {pendencias.total === 1 ? 'pendência' : 'pendências'} ainda sem resolver
                </p>
                <ul className="text-[11px] text-ink list-disc pl-5 space-y-1 max-h-28 overflow-auto">
                  {pendencias.itens.slice(0, 8).map((item, idx) => (
                    <li key={`${item}-${idx}`}>{item}</li>
                  ))}
                  {pendencias.itens.length > 8 && (
                    <li>e mais {pendencias.itens.length - 8} item(s)</li>
                  )}
                </ul>
                <button
                  type="button"
                  onClick={() =>
                    setAckAssinatura((atual) => (atual === assinaturaPendencias ? null : assinaturaPendencias))
                  }
                  aria-pressed={ackAtual}
                  className={`w-full min-h-[40px] py-2 px-3 rounded-xl text-[11px] font-extrabold border transition-colors ${
                    ackAtual
                      ? 'bg-gold text-white border-gold'
                      : 'bg-white text-gold border-gold/50 hover:bg-gold/5'
                  }`}
                >
                  {ackAtual ? '✓ Li e confirmo que quero publicar assim' : 'Li e desejo publicar mesmo assim'}
                </button>
                <p className="text-[10px] text-muted leading-snug">
                  Os campos pendentes ficarão como estão. O crédito só será debitado depois desta confirmação.
                </p>
              </div>
            )}

            {/* Mensagem de Erro / Saldo */}
            {errorMessage && (
              <div className="p-4 bg-danger/10 border border-danger/30 rounded-2xl text-left space-y-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
                  <p className="text-xs font-bold text-danger">{errorMessage}</p>
                </div>

                {errorCode === 'SALDO_INSUFICIENTE' && (
                  <div className="pt-2">
                    <Link
                      href="/planos"
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-brand-900 text-white rounded-xl text-xs font-bold shadow hover:bg-brand-800 transition-colors"
                    >
                      <CreditCard className="w-4 h-4" />
                      Recarregar Créditos Agora
                    </Link>
                  </div>
                )}
              </div>
            )}

            {/* Botões do Modal */}
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                disabled={isPublishing}
                onClick={() => setShowModal(false)}
                className="flex-1 min-h-[48px] py-3 px-4 border border-line text-ink rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-paper transition-colors"
              >
                Voltar
              </button>

              <button
                type="button"
                disabled={isPublishing || !podePublicar}
                onClick={handleConfirmPublish}
                className="flex-1 min-h-[48px] py-3 px-4 bg-success hover:bg-success text-white rounded-xl text-xs font-extrabold uppercase tracking-wider shadow-md flex items-center justify-center gap-2 transition-all active:scale-98 disabled:opacity-50"
              >
                {isPublishing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Publicando...</span>
                  </>
                ) : (
                  <span>{pendencias.total > 0 ? 'Publicar com pendências' : 'Aprovar e publicar'}</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
