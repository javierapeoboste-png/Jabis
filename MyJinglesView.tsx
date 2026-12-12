import {
  CheckCircle2,
  Download,
  Film,
  Loader2,
  LogIn,
  LogOut,
  Music,
  Play,
  RefreshCw,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  type OrderRecord,
  type SongRecord,
} from '../lib/firebase';
import {
  downloadProtectedFullMp3,
  downloadProtectedFullMp4,
  formatAudioTime,
} from '../lib/player';
import { verifyAndSyncOrderStatus } from '../lib/payment';

interface MyJinglesViewProps {
  user: User | null;
  authReady: boolean;
  onSignIn: () => Promise<User | null>;
  onSignOut: () => Promise<void>;
  onOpenSong: (song: SongRecord) => void;
  onCreateNew: () => void;
}

export function MyJinglesView({
  user,
  authReady,
  onSignIn,
  onSignOut,
  onOpenSong,
  onCreateNew,
}: MyJinglesViewProps) {
  const [songs, setSongs] = useState<SongRecord[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [checkingOrderId, setCheckingOrderId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadUserLibrary = async (uid: string) => {
    setLoading(true);
    try {
      const songsQuery = query(
        collection(db, 'songs'),
        where('userId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(50),
      );
      const ordersQuery = query(
        collection(db, 'orders'),
        where('userId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(50),
      );
      const [songsSnap, ordersSnap] = await Promise.all([
        getDocs(songsQuery).catch((err) => handleFirestoreError(err, OperationType.LIST, 'songs')),
        getDocs(ordersQuery).catch((err) => handleFirestoreError(err, OperationType.LIST, 'orders')),
      ]);

      setSongs(songsSnap.docs.map((d) => d.data() as SongRecord));
      setOrders(ordersSnap.docs.map((d) => d.data() as OrderRecord));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!authReady || !user) {
      setSongs([]);
      setOrders([]);
      return;
    }
    void loadUserLibrary(user.uid);
  }, [authReady, user]);

  const handleCheckOrder = async (orderId: string) => {
    setCheckingOrderId(orderId);
    setStatusMessage(null);
    try {
      const result = await verifyAndSyncOrderStatus(orderId);
      if (result.order.status === 'paid') {
        setStatusMessage(
          `Orden ${result.order.buyOrder} confirmada (Código autorización: ${result.order.authorizationCode || 'OK'}). Tu jingle ya está desbloqueado.`,
        );
      } else {
        setStatusMessage(
          `Estado actual de la orden ${result.order.buyOrder}: ${result.order.status.toUpperCase()}.`,
        );
      }
      if (user) await loadUserLibrary(user.uid);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'No se pudo consultar la orden.');
    } finally {
      setCheckingOrderId(null);
    }
  };

  if (!authReady) {
    return (
      <section className="py-20 px-4 text-center">
        <Loader2 className="w-7 h-7 animate-spin mx-auto text-[#8B5CF6]" />
      </section>
    );
  }

  if (!user) {
    return (
      <section className="py-16 sm:py-24 px-4 max-w-xl mx-auto">
        <div className="rounded-3xl border border-[#F8FAFF]/15 bg-[#111329]/80 backdrop-blur-xl p-8 sm:p-10 text-center">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F8FAFF] mb-3">
            Accede a tus jingles y compras
          </h1>
          <p className="text-sm sm:text-base text-[#F8FAFF]/75 mb-8">
            Inicia sesión con Google para escuchar tus creaciones, consultar el estado de tus pagos
            en Webpay y descargar tus MP3 desbloqueados.
          </p>
          <button
            type="button"
            onClick={() => void onSignIn()}
            className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-xl bg-gradient-to-r from-[#4338CA] to-[#6366F1] hover:brightness-110 text-sm font-semibold text-[#F8FAFF] cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            Iniciar sesión con Google
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="py-10 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#F8FAFF]/10 pb-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F8FAFF]">
            Mis jingles y pedidos
          </h1>
          <p className="text-sm text-[#F8FAFF]/65 mt-1">
            Conectado como {user.displayName || user.email}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCreateNew}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#4338CA] to-[#6366F1] hover:brightness-110 text-sm font-semibold text-[#F8FAFF] cursor-pointer whitespace-nowrap"
          >
            Nuevo jingle
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#F8FAFF]/20 hover:bg-[#F8FAFF]/10 text-sm font-medium text-[#F8FAFF]/85 cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            Cerrar sesión
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="rounded-2xl border border-[#8B5CF6]/40 bg-[#4338CA]/25 px-5 py-4 text-sm text-[#F8FAFF]">
          {statusMessage}
        </div>
      )}

      {/* Songs Grid */}
      <div>
        <h2 className="font-display text-xl font-semibold text-[#F8FAFF] mb-4">
          Tus canciones generadas
        </h2>

        {loading ? (
          <div className="py-12 text-center text-[#F8FAFF]/60">Cargando tus jingles...</div>
        ) : songs.length === 0 ? (
          <div className="rounded-2xl border border-[#F8FAFF]/12 bg-[#111329]/70 p-8 text-center">
            <Music className="w-8 h-8 text-[#8B5CF6] mx-auto mb-3" />
            <p className="text-sm text-[#F8FAFF]/75 mb-4">
              Aún no has creado ningún jingle con esta cuenta.
            </p>
            <button
              type="button"
              onClick={onCreateNew}
              className="px-5 py-2.5 rounded-xl bg-[#6366F1] hover:bg-[#4338CA] text-sm font-semibold text-[#F8FAFF] cursor-pointer"
            >
              Crear mi primer jingle
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {songs.map((song) => (
              <div
                key={song.id}
                className="rounded-2xl border border-[#F8FAFF]/12 bg-[#111329]/75 backdrop-blur-md p-6 flex flex-col justify-between gap-5"
              >
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#F8FAFF]/60 mb-2">
                    <span>{song.brandName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{song.musicStyle}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">
                      {formatAudioTime(song.isUnlocked ? song.fullDuration : song.previewDuration)}
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-semibold text-[#F8FAFF] mb-2">
                    {song.title}
                  </h3>
                  <div className="text-xs font-medium">
                    {song.isUnlocked ? (
                      <span className="inline-flex items-center gap-1.5 text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Desbloqueado completo
                      </span>
                    ) : (
                      <span className="text-[#8B5CF6]">
                        {song.hasVideo
                          ? `Vista previa (${Math.round(song.videoPreviewDuration || 40)}s video · 50s audio)`
                          : 'Vista previa gratuita (50s)'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenSong(song)}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#F8FAFF]/20 hover:bg-[#F8FAFF]/10 text-xs font-semibold text-[#F8FAFF] cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    {song.isUnlocked ? 'Ver / Escuchar' : 'Escuchar / Desbloquear'}
                  </button>
                  {song.isUnlocked && song.hasVideo !== false && (
                    <button
                      type="button"
                      title="Descargar video MP4"
                      aria-label={`Descargar video MP4 de ${song.title}`}
                      onClick={() =>
                        void downloadProtectedFullMp4(song.id, `${song.brandName}_${song.title}`)
                      }
                      className="p-2.5 rounded-xl bg-[#8B5CF6] hover:bg-[#6366F1] text-[#F8FAFF] cursor-pointer"
                    >
                      <Film className="w-4 h-4" />
                    </button>
                  )}
                  {song.isUnlocked && (
                    <button
                      type="button"
                      title="Descargar audio MP3"
                      aria-label={`Descargar MP3 de ${song.title}`}
                      onClick={() =>
                        void downloadProtectedFullMp3(song.id, `${song.brandName}_${song.title}`)
                      }
                      className="p-2.5 rounded-xl bg-[#6366F1] hover:bg-[#4338CA] text-[#F8FAFF] cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Orders Status Check Table */}
      {orders.length > 0 && (
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F8FAFF] mb-4">
            Estado de compras y órdenes Webpay
          </h2>
          <div className="rounded-2xl border border-[#F8FAFF]/12 bg-[#111329]/75 backdrop-blur-md overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#F8FAFF]/10 text-xs text-[#F8FAFF]/60">
                  <th className="py-3.5 px-4 font-medium">Orden</th>
                  <th className="py-3.5 px-4 font-medium">Marca / Jingle</th>
                  <th className="py-3.5 px-4 font-medium text-right">Monto</th>
                  <th className="py-3.5 px-4 font-medium">Estado</th>
                  <th className="py-3.5 px-4 font-medium text-right">Verificación</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F8FAFF]/10">
                {orders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-[#F8FAFF]/[0.03]">
                    <td className="py-3.5 px-4 font-mono text-xs text-[#F8FAFF]/80">
                      {ord.buyOrder}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-[#F8FAFF]">{ord.brandName}</div>
                      <div className="text-xs text-[#F8FAFF]/60">{ord.songTitle}</div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-right text-[#F8FAFF]">
                      ${ord.amount.toLocaleString('es-CL')}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-medium">
                      {ord.status === 'paid' && <span className="text-emerald-300">Pagado</span>}
                      {ord.status === 'pending' && <span className="text-amber-300">Pendiente</span>}
                      {ord.status === 'cancelled' && <span className="text-[#F8FAFF]/60">Cancelado</span>}
                      {ord.status === 'failed' && <span className="text-red-300">Rechazado</span>}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => void handleCheckOrder(ord.id)}
                        disabled={checkingOrderId === ord.id}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#F8FAFF]/20 hover:bg-[#F8FAFF]/10 text-xs font-medium text-[#F8FAFF] cursor-pointer disabled:opacity-50"
                      >
                        {checkingOrderId === ord.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        Consultar estado
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
