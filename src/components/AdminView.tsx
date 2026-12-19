import React, { useMemo, useState } from 'react';
import { ShieldAlert, CheckCircle2, XCircle, Eye, X } from 'lucide-react';
import type { PaymentReceipt } from '../types';

interface AdminViewProps {
  receipts: PaymentReceipt[];
  onApproveReceipt: (receipt: PaymentReceipt, adminNote: string) => Promise<void>;
  onRejectReceipt: (receipt: PaymentReceipt, adminNote: string) => Promise<void>;
}

export const AdminView: React.FC<AdminViewProps> = ({
  receipts,
  onApproveReceipt,
  onRejectReceipt,
}) => {
  const [filter, setFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const pendingCount = receipts.filter((r) => r.status === 'pending').length;

  const filtered = useMemo(() => {
    if (filter === 'all') return receipts;
    return receipts.filter((r) => r.status === filter);
  }, [receipts, filter]);

  const handleAction = async (receipt: PaymentReceipt, action: 'approve' | 'reject') => {
    setProcessingId(receipt.id);
    try {
      const note = (notesById[receipt.id] || '').trim();
      if (action === 'approve') {
        await onApproveReceipt(receipt, note);
      } else {
        await onRejectReceipt(receipt, note);
      }
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 pb-28">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">Panel de Administrador</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Revisión de comprobantes de transferencia manual y activación automática del Plan Premium.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#111115] border border-zinc-800 rounded-xl w-fit">
          {[
            { id: 'pending', label: `Pendientes (${pendingCount})` },
            { id: 'approved', label: 'Aprobados' },
            { id: 'rejected', label: 'Rechazados' },
            { id: 'all', label: 'Todos' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id as typeof filter)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                filter === tab.id ? 'bg-[#E11D38] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Red Alert Banner when pending receipts exist */}
      {pendingCount > 0 && (
        <div className="p-4 rounded-2xl bg-[#E11D38]/15 border border-[#E11D38]/50 flex items-center gap-3">
          <ShieldAlert className="w-5 h-5 text-[#E11D38] shrink-0" />
          <p className="text-sm text-white font-medium">
            Tienes <strong className="tabular-nums">{pendingCount}</strong> comprobante
            {pendingCount === 1 ? '' : 's'} pendiente{pendingCount === 1 ? '' : 's'} por validar. Al aprobar se activa el Plan Premium (80 diarios + 400 semanales) y se genera el código de acceso automáticamente.
          </p>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#111115] border border-zinc-800 p-10 text-center text-sm text-zinc-500">
          No hay comprobantes en esta categoría.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((receipt) => (
            <div
              key={receipt.id}
              className="rounded-2xl bg-[#111115] border border-zinc-800 p-5 flex flex-col lg:flex-row gap-5"
            >
              {/* Receipt Thumbnail */}
              <div className="lg:w-52 shrink-0 space-y-2">
                <button
                  type="button"
                  onClick={() => setPreviewImage(receipt.receiptImageData)}
                  className="relative w-full h-36 rounded-xl overflow-hidden bg-black border border-zinc-800 group cursor-pointer"
                >
                  <img
                    src={receipt.receiptImageData}
                    alt={`Comprobante de ${receipt.userName}`}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 text-xs text-white font-semibold">
                    <Eye className="w-4 h-4" />
                    Ampliar
                  </span>
                </button>
              </div>

              {/* Details & Controls */}
              <div className="flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-white">{receipt.userName}</h3>
                    <span
                      className={`text-xs font-semibold ${
                        receipt.status === 'approved'
                          ? 'text-emerald-400'
                          : receipt.status === 'rejected'
                            ? 'text-[#E11D38]'
                            : 'text-amber-400'
                      }`}
                    >
                      {receipt.status === 'approved'
                        ? 'Aprobado'
                        : receipt.status === 'rejected'
                          ? 'Rechazado'
                          : 'Pendiente de revisión'}
                    </span>
                  </div>

                  <div className="text-xs text-zinc-400 space-x-2">
                    <span>{receipt.userEmail}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-white font-semibold tabular-nums">
                      ${receipt.amountMxn} MXN
                    </span>
                  </div>

                  {receipt.concept && (
                    <p className="text-sm text-zinc-300 pt-1">Concepto: {receipt.concept}</p>
                  )}

                  {receipt.generatedAccessCode && (
                    <p className="text-xs text-emerald-400 font-mono">
                      Código generado: {receipt.generatedAccessCode}
                    </p>
                  )}
                  {receipt.adminNote && (
                    <p className="text-xs text-zinc-400">Nota admin: {receipt.adminNote}</p>
                  )}
                </div>

                {receipt.status === 'pending' && (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-2 border-t border-zinc-800/80">
                    <input
                      type="text"
                      value={notesById[receipt.id] || ''}
                      onChange={(e) =>
                        setNotesById((prev) => ({ ...prev, [receipt.id]: e.target.value }))
                      }
                      placeholder="Nota opcional para el usuario..."
                      className="flex-1 bg-[#09090C] border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#E11D38]"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={processingId === receipt.id}
                        onClick={() => void handleAction(receipt, 'reject')}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-300 cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-4 h-4 text-[#E11D38]" />
                        Rechazar
                      </button>
                      <button
                        type="button"
                        disabled={processingId === receipt.id}
                        onClick={() => void handleAction(receipt, 'approve')}
                        className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#E11D38] hover:bg-[#F42442] text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {processingId === receipt.id ? 'Procesando...' : 'Aprobar y activar Premium'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Fullscreen Receipt Lightbox */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-6"
          onClick={() => setPreviewImage(null)}
        >
          <div className="relative max-w-3xl max-h-[85vh]" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPreviewImage(null)}
              className="absolute -top-10 right-0 p-1.5 text-zinc-300 hover:text-white cursor-pointer"
            >
              <X className="w-6 h-6" />
            </button>
            <img
              src={previewImage}
              alt="Comprobante ampliado"
              className="max-h-[82vh] max-w-full rounded-xl border border-zinc-700 object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
