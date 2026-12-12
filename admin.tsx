import './admin.css';
import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  type Timestamp,
} from 'firebase/firestore';
import {
  BarChart3,
  CheckCircle2,
  CreditCard,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Music,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  Sliders,
  Trash2,
} from 'lucide-react';
import { BackgroundVideo } from '../src/components/BackgroundVideo';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import { OFFICIAL_LOGO_SRC } from '../src/components/Header';
import {
  checkIsAdminUser,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
  subscribeToAuth,
  type CommercialSettings,
  type OrderRecord,
  type SongRecord,
} from '../src/lib/firebase';

type AdminTab = 'dashboard' | 'commercial' | 'jingles' | 'orders' | 'technical';

interface PaymentRecord {
  id: string;
  orderId: string;
  songId: string;
  userId: string;
  buyOrder: string;
  amount: number;
  authorizationCode: string;
  cardLast4?: string;
  paymentTypeCode?: string;
  status: string;
  createdAt?: Timestamp | string;
}

interface PromotionRecord {
  id: string;
  code: string;
  description: string;
  discountPercent: number;
  active: boolean;
}

interface TechStatus {
  musicProvider: {
    name: string;
    models: string[];
    configured: boolean;
    kieConfigured?: boolean;
    geminiConfigured?: boolean;
  };
  webpay: {
    environment: 'integration' | 'production';
    productionCredentialsPresent: boolean;
    integrationReady: boolean;
  };
  firebase: {
    projectId: string;
    firestoreDatabaseId: string;
    configured: boolean;
  };
}

const DEFAULT_SETTINGS: CommercialSettings = {
  priceClp: 19900,
  salesEnabled: true,
  discountPercent: 0,
  previewDurationSeconds: 50,
  unlockHeadline: '¡Tu jingle está listo!',
  unlockDescription:
    'Ya puedes escuchar una parte de tu canción. Desbloquea la versión completa y haz que tu marca suene en todas partes.',
  musicProvider: 'Kie.ai ai-music-api/generate (V6)',
  webpayEnvironment: 'integration',
};

function formatDate(ts: Timestamp | string | undefined): string {
  if (!ts) return '—';
  if (typeof ts === 'string') {
    return new Date(ts).toLocaleString('es-CL');
  }
  if (typeof ts.toDate === 'function') {
    return ts.toDate().toLocaleString('es-CL');
  }
  return '—';
}

function AdminApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [checkingAdmin, setCheckingAdmin] = useState(true);

  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [loadingData, setLoadingData] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [songs, setSongs] = useState<SongRecord[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [clientCount, setClientCount] = useState(0);
  const [promotions, setPromotions] = useState<PromotionRecord[]>([]);
  const [settings, setSettings] = useState<CommercialSettings>(DEFAULT_SETTINGS);
  const [techStatus, setTechStatus] = useState<TechStatus | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [newPromoCode, setNewPromoCode] = useState('');
  const [newPromoDesc, setNewPromoDesc] = useState('');
  const [newPromoDiscount, setNewPromoDiscount] = useState(15);
  const [savingSettings, setSavingSettings] = useState(false);
  const [testingKie, setTestingKie] = useState(false);
  const [kieTestResult, setKieTestResult] = useState<{
    endpoint?: string;
    httpStatus?: number;
    ok?: boolean;
    taskId?: string | null;
    payload?: unknown;
    response?: unknown;
    error?: string;
  } | null>(null);

  useEffect(() => {
    const unsub = subscribeToAuth((nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setIsAdmin(false);
        setCheckingAdmin(false);
        return;
      }
      setCheckingAdmin(true);
      void checkIsAdminUser(nextUser)
        .then(setIsAdmin)
        .finally(() => setCheckingAdmin(false));
    });
    return unsub;
  }, []);

  const loadAllAdminData = useCallback(async () => {
    if (!user || !isAdmin) return;
    setLoadingData(true);
    setFeedback(null);
    try {
      const idToken = await user.getIdToken();

      const [songsSnap, ordersSnap, paymentsSnap, usersSnap, promosSnap, settingsSnap, serverOverviewRes, techRes] =
        await Promise.all([
          getDocs(query(collection(db, 'songs'), orderBy('createdAt', 'desc'), limit(100))).catch((e) =>
            handleFirestoreError(e, OperationType.LIST, 'songs'),
          ),
          getDocs(query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(100))).catch((e) =>
            handleFirestoreError(e, OperationType.LIST, 'orders'),
          ),
          getDocs(query(collection(db, 'payments'), orderBy('createdAt', 'desc'), limit(100))).catch(
            (e) => handleFirestoreError(e, OperationType.LIST, 'payments'),
          ),
          getDocs(query(collection(db, 'users'), limit(200))).catch((e) =>
            handleFirestoreError(e, OperationType.LIST, 'users'),
          ),
          getDocs(query(collection(db, 'promotions'), orderBy('createdAt', 'desc'), limit(50))).catch(
            (e) => handleFirestoreError(e, OperationType.LIST, 'promotions'),
          ),
          getDoc(doc(db, 'settings', 'commercial')).catch((e) =>
            handleFirestoreError(e, OperationType.GET, 'settings/commercial'),
          ),
          fetch('/api/admin/overview', {
            headers: { Authorization: `Bearer ${idToken}` },
          }),
          fetch('/api/admin/tech-status', {
            headers: { Authorization: `Bearer ${idToken}` },
          }),
        ]);

      setSongs(songsSnap.docs.map((d) => d.data() as SongRecord));
      setOrders(ordersSnap.docs.map((d) => d.data() as OrderRecord));
      setPayments(paymentsSnap.docs.map((d) => d.data() as PaymentRecord));
      setClientCount(usersSnap.size);
      setPromotions(promosSnap.docs.map((d) => d.data() as PromotionRecord));

      if (settingsSnap.exists()) {
        setSettings((prev) => ({ ...prev, ...(settingsSnap.data() as Partial<CommercialSettings>) }));
      } else if (serverOverviewRes.ok) {
        const overview = (await serverOverviewRes.json()) as { settings?: CommercialSettings };
        if (overview.settings) setSettings(overview.settings);
      }

      if (techRes.ok) {
        setTechStatus((await techRes.json()) as TechStatus);
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error cargando datos del panel.',
      });
    } finally {
      setLoadingData(false);
    }
  }, [user, isAdmin]);

  useEffect(() => {
    if (authReady && isAdmin) {
      void loadAllAdminData();
    }
  }, [authReady, isAdmin, loadAllAdminData]);

  const handleSaveSettings = async () => {
    if (!user) return;
    setSavingSettings(true);
    setFeedback(null);
    try {
      const payload: CommercialSettings = {
        priceClp: Math.max(50, Math.round(Number(settings.priceClp) || 19900)),
        salesEnabled: Boolean(settings.salesEnabled),
        discountPercent: Math.max(0, Math.min(95, Math.round(Number(settings.discountPercent) || 0))),
        previewDurationSeconds: Math.max(
          10,
          Math.min(180, Math.round(Number(settings.previewDurationSeconds) || 50)),
        ),
        unlockHeadline: settings.unlockHeadline.trim().slice(0, 160) || '¡Tu jingle está listo!',
        unlockDescription:
          settings.unlockDescription.trim().slice(0, 400) ||
          'Ya puedes escuchar una parte de tu canción.',
        musicProvider: settings.musicProvider.trim().slice(0, 80) || 'Kie.ai ai-music-api/generate (V6)',
        webpayEnvironment: settings.webpayEnvironment,
      };

      await setDoc(doc(db, 'settings', 'commercial'), {
        ...payload,
        updatedAt: serverTimestamp(),
      });

      const idToken = await user.getIdToken();
      await fetch('/api/admin/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ ...payload, promotions }),
      });

      setSettings(payload);
      setFeedback({ type: 'ok', text: 'Configuración comercial y técnica guardada correctamente.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo guardar la configuración.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRunKieMinimalTest = async () => {
    if (!user) return;
    setTestingKie(true);
    setKieTestResult(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/kie-minimal-test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
      });
      const data = (await res.json()) as {
        endpoint?: string;
        httpStatus?: number;
        ok?: boolean;
        taskId?: string | null;
        payload?: unknown;
        response?: unknown;
        error?: string;
      };
      setKieTestResult(data);
    } catch (err) {
      setKieTestResult({
        ok: false,
        error: err instanceof Error ? err.message : 'No se pudo ejecutar la prueba de Kie.ai.',
      });
    } finally {
      setTestingKie(false);
    }
  };

  const handleCreatePromo = async () => {
    if (!user) return;
    const code = newPromoCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (code.length < 2) {
      setFeedback({ type: 'err', text: 'Ingresa un código promocional válido (mínimo 2 caracteres).' });
      return;
    }
    const promoId = `promo_${code.toLowerCase()}`;
    const promo: PromotionRecord = {
      id: promoId,
      code,
      description: newPromoDesc.trim().slice(0, 200) || `Descuento ${newPromoDiscount}%`,
      discountPercent: Math.max(1, Math.min(95, Math.round(Number(newPromoDiscount) || 10))),
      active: true,
    };

    try {
      await setDoc(doc(db, 'promotions', promoId), {
        ...promo,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const updatedPromos = [promo, ...promotions.filter((p) => p.id !== promoId)];
      setPromotions(updatedPromos);
      const idToken = await user.getIdToken();
      await fetch('/api/admin/promotions/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ promotions: updatedPromos }),
      });
      setNewPromoCode('');
      setNewPromoDesc('');
      setFeedback({ type: 'ok', text: `Promoción ${promo.code} creada y sincronizada.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error creando promoción.',
      });
    }
  };

  const handleDeletePromo = async (promoId: string) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'promotions', promoId));
      const updatedPromos = promotions.filter((p) => p.id !== promoId);
      setPromotions(updatedPromos);
      const idToken = await user.getIdToken();
      await fetch('/api/admin/promotions/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ promotions: updatedPromos }),
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error eliminando promoción.',
      });
    }
  };

  const paidOrders = orders.filter((o) => o.status === 'paid');
  const pendingOrders = orders.filter((o) => o.status === 'pending');
  const totalRevenueClp = paidOrders.reduce((acc, o) => acc + (o.amount || 0), 0);

  const filteredSongs = songs.filter(
    (s) =>
      !searchTerm.trim() ||
      s.brandName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.title.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  if (!authReady || checkingAdmin) {
    return (
      <div className="relative min-h-screen flex items-center justify-center">
        <BackgroundVideo />
        <Loader2 className="relative z-10 w-8 h-8 animate-spin text-[#8B5CF6]" />
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <div className="relative min-h-screen flex items-center justify-center p-6">
        <BackgroundVideo />
        <div className="relative z-10 max-w-md w-full rounded-3xl border border-[#F8FAFF]/15 bg-[#111329]/90 backdrop-blur-xl p-8 text-center shadow-2xl">
          <img
            src={OFFICIAL_LOGO_SRC}
            alt="Jingle Studio AI"
            className="h-12 w-auto mx-auto mb-6 object-contain"
          />
          <div className="w-12 h-12 rounded-2xl bg-[#4338CA]/35 border border-[#8B5CF6]/40 flex items-center justify-center mx-auto mb-4">
            {user ? <ShieldAlert className="w-6 h-6 text-amber-300" /> : <Lock className="w-6 h-6 text-[#8B5CF6]" />}
          </div>
          <h1 className="font-display text-2xl font-bold text-[#F8FAFF] mb-2">
            Panel de Administración
          </h1>
          <p className="text-sm text-[#F8FAFF]/75 mb-6">
            {user
              ? `La cuenta ${user.email} no posee permisos de administrador en este proyecto.`
              : 'Acceso exclusivo para administradores autorizados de Jingle Studio AI.'}
          </p>
          <div className="flex flex-col gap-3">
            {!user ? (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-[#4338CA] to-[#6366F1] hover:brightness-110 text-sm font-semibold text-[#F8FAFF] cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                Ingresar con Google (Admin)
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-[#F8FAFF]/20 hover:bg-[#F8FAFF]/10 text-sm font-medium text-[#F8FAFF] cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Cambiar de cuenta
              </button>
            )}
            <a
              href="/"
              className="text-xs text-[#F8FAFF]/65 hover:text-[#F8FAFF] py-2"
            >
              Volver a Jingle Studio AI
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen flex flex-col lg:flex-row text-[#F8FAFF]">
      <BackgroundVideo />

      {/* Sidebar */}
      <aside className="relative z-10 lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-[#F8FAFF]/10 bg-[#111329]/85 backdrop-blur-xl p-5 flex flex-col justify-between">
        <div>
          <a href="/" className="block mb-8">
            <img
              src={OFFICIAL_LOGO_SRC}
              alt="Jingle Studio AI"
              className="h-9 w-auto object-contain"
            />
          </a>

          <nav className="flex lg:flex-col gap-1.5 overflow-x-auto">
            {[
              { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
              { id: 'commercial', label: 'Config. comercial', icon: Sliders },
              { id: 'jingles', label: 'Jingles', icon: Music },
              { id: 'orders', label: 'Órdenes y pagos', icon: CreditCard },
              { id: 'technical', label: 'Config. técnica', icon: Settings },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id as AdminTab)}
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#4338CA]/45 text-[#F8FAFF] border border-[#8B5CF6]/40'
                      : 'text-[#F8FAFF]/70 hover:text-[#F8FAFF] hover:bg-[#F8FAFF]/5'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:block pt-6 border-t border-[#F8FAFF]/10 space-y-3">
          <div className="text-xs text-[#F8FAFF]/60 truncate">{user.email}</div>
          <div className="flex items-center gap-2">
            <a
              href="/"
              className="flex-1 text-center px-3 py-2 rounded-lg border border-[#F8FAFF]/15 hover:bg-[#F8FAFF]/10 text-xs font-medium"
            >
              Ver sitio
            </a>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="px-3 py-2 rounded-lg border border-[#F8FAFF]/15 hover:bg-[#F8FAFF]/10 text-xs font-medium cursor-pointer"
            >
              Salir
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="relative z-10 flex-1 p-5 sm:p-8 lg:p-10 max-w-6xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F8FAFF]">
              {tab === 'dashboard' && 'Resumen Ejecutivo'}
              {tab === 'commercial' && 'Configuración Comercial y Promociones'}
              {tab === 'jingles' && 'Administración de Jingles'}
              {tab === 'orders' && 'Órdenes y Pagos Verificados'}
              {tab === 'technical' && 'Configuración Técnica e Integraciones'}
            </h1>
            <p className="text-xs text-[#F8FAFF]/60 mt-1">
              Panel de control · Jingle Studio AI
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadAllAdminData()}
            disabled={loadingData}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#F8FAFF]/20 bg-[#111329]/70 hover:bg-[#F8FAFF]/10 text-xs font-semibold cursor-pointer self-start"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
            Actualizar datos
          </button>
        </div>

        {feedback && (
          <div
            className={`mb-6 rounded-xl border px-4 py-3 text-sm ${
              feedback.type === 'ok'
                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100'
                : 'border-red-400/40 bg-red-500/15 text-red-100'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* TAB: DASHBOARD */}
        {tab === 'dashboard' && (
          <div className="space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {[
                { label: 'Jingles generados', value: String(songs.length) },
                { label: 'Total clientes', value: String(clientCount) },
                { label: 'Ventas realizadas', value: String(paidOrders.length) },
                { label: 'Ingresos CLP', value: `$${totalRevenueClp.toLocaleString('es-CL')}` },
                { label: 'Compras pendientes', value: String(pendingOrders.length) },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-2xl border border-[#F8FAFF]/12 bg-[#111329]/80 backdrop-blur-md p-5"
                >
                  <div className="text-xs text-[#F8FAFF]/60 mb-2">{kpi.label}</div>
                  <div className="font-mono text-2xl font-bold text-[#F8FAFF]">{kpi.value}</div>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-[#F8FAFF]/12 bg-[#111329]/80 backdrop-blur-md overflow-hidden">
              <div className="px-6 py-4 border-b border-[#F8FAFF]/10">
                <h2 className="font-display text-lg font-semibold">Últimos pedidos</h2>
              </div>
              {orders.length === 0 ? (
                <div className="p-8 text-sm text-[#F8FAFF]/60 text-center">
                  Aún no hay pedidos registrados.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#F8FAFF]/10 text-xs text-[#F8FAFF]/60">
                        <th className="py-3 px-4 font-medium">Orden</th>
                        <th className="py-3 px-4 font-medium">Marca</th>
                        <th className="py-3 px-4 font-medium text-right">Monto</th>
                        <th className="py-3 px-4 font-medium">Estado</th>
                        <th className="py-3 px-4 font-medium">Fecha</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F8FAFF]/10">
                      {orders.slice(0, 10).map((ord) => (
                        <tr key={ord.id} className="hover:bg-[#F8FAFF]/[0.03]">
                          <td className="py-3 px-4 font-mono text-xs">{ord.buyOrder}</td>
                          <td className="py-3 px-4">{ord.brandName}</td>
                          <td className="py-3 px-4 font-mono text-right">
                            ${ord.amount.toLocaleString('es-CL')}
                          </td>
                          <td className="py-3 px-4 text-xs font-medium capitalize">{ord.status}</td>
                          <td className="py-3 px-4 text-xs text-[#F8FAFF]/65">
                            {formatDate(ord.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB: COMMERCIAL */}
        {tab === 'commercial' && (
          <div className="space-y-8">
            <div className="rounded-2xl border border-[#F8FAFF]/12 bg-[#111329]/80 backdrop-blur-md p-6 sm:p-8 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-medium text-[#F8FAFF]/75 mb-2">
                    Precio del jingle (CLP)
                  </label>
                  <input
                    type="number"
                    min={50}
                    value={settings.priceClp}
                    onChange={(e) =>
                      setSettings({ ...settings, priceClp: Number(e.target.value) })
                    }
                    className="w-full px-4 py-2.5 rounded-xl border border-[#F8FAFF]/15 bg-[#111329] font-mono text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#F8FAFF]/75 mb-2">
                    Descuento global (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={95}
                    value={settings.discountPercent}
                    onChange={(e) =>
                      setSettings({ ...settings, discountPercent: Number(e.target.value) })
                    }
                    className="w-full px-4 py-2.5 rounded-xl border border-[#F8FAFF]/15 bg-[#111329] font-mono text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#F8FAFF]/75 mb-2">
                    Duración de vista previa gratuita (segundos)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={180}
                    value={settings.previewDurationSeconds}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        previewDurationSeconds: Number(e.target.value),
                      })
                    }
                    className="w-full px-4 py-2.5 rounded-xl border border-[#F8FAFF]/15 bg-[#111329] font-mono text-sm"
                  />
                </div>

                <div className="flex items-center justify-between rounded-xl border border-[#F8FAFF]/15 bg-[#111329] px-4 py-3">
                  <div>
                    <div className="text-sm font-medium">Estado de ventas</div>
                    <div className="text-xs text-[#F8FAFF]/60">
                      {settings.salesEnabled ? 'Ventas activas' : 'Ventas pausadas'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings({ ...settings, salesEnabled: !settings.salesEnabled })
                    }
                    className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                      settings.salesEnabled
                        ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                        : 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                    }`}
                  >
                    {settings.salesEnabled ? 'Activas' : 'Desactivadas'}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#F8FAFF]/75 mb-2">
                  Título comercial de desbloqueo
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={settings.unlockHeadline}
                  onChange={(e) => setSettings({ ...settings, unlockHeadline: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl border border-[#F8FAFF]/15 bg-[#111329] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#F8FAFF]/75 mb-2">
                  Texto comercial descriptivo
                </label>
                <textarea
                  rows={3}
                  maxLength={400}
                  value={settings.unlockDescription}
                  onChange={(e) =>
                    setSettings({ ...settings, unlockDescription: e.target.value })
                  }
                  className="w-full px-4 py-2.5 rounded-xl border border-[#F8FAFF]/15 bg-[#111329] text-sm resize-none"
                />
              </div>

              <button
                type="button"
                onClick={() => void handleSaveSettings()}
                disabled={savingSettings}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#4338CA] to-[#6366F1] hover:brightness-110 text-sm font-semibold cursor-pointer"
              >
                {savingSettings ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                Guardar configuración comercial
              </button>
            </div>

            {/* Promotions */}
            <div className="rounded-2xl border border-[#F8FAFF]/12 bg-[#111329]/80 backdrop-blur-md p-6 sm:p-8 space-y-5">
              <h2 className="font-display text-lg font-semibold">Códigos promocionales</h2>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  placeholder="Código (ej. LANZA20)"
                  value={newPromoCode}
                  onChange={(e) => setNewPromoCode(e.target.value)}
                  className="px-4 py-2.5 rounded-xl border border-[#F8FAFF]/15 bg-[#111329] text-sm uppercase"
                />
                <input
                  type="text"
                  placeholder="Descripción"
                  value={newPromoDesc}
                  onChange={(e) => setNewPromoDesc(e.target.value)}
                  className="sm:col-span-2 px-4 py-2.5 rounded-xl border border-[#F8FAFF]/15 bg-[#111329] text-sm"
                />
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={1}
                    max={95}
                    value={newPromoDiscount}
                    onChange={(e) => setNewPromoDiscount(Number(e.target.value))}
                    className="w-20 px-3 py-2.5 rounded-xl border border-[#F8FAFF]/15 bg-[#111329] font-mono text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCreatePromo()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#6366F1] hover:bg-[#4338CA] text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Crear
                  </button>
                </div>
              </div>

              {promotions.length > 0 && (
                <div className="divide-y divide-[#F8FAFF]/10 border-t border-[#F8FAFF]/10 pt-2">
                  {promotions.map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                      <div>
                        <span className="font-mono font-semibold text-[#8B5CF6]">{p.code}</span>
                        <span className="mx-2 text-[#F8FAFF]/40">·</span>
                        <span className="text-[#F8FAFF]/80">{p.description}</span>
                        <span className="mx-2 text-[#F8FAFF]/40">·</span>
                        <span className="font-mono text-emerald-300">-{p.discountPercent}%</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeletePromo(p.id)}
                        className="p-2 rounded-lg hover:bg-red-500/20 text-[#F8FAFF]/60 hover:text-red-300 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB: JINGLES */}
        {tab === 'jingles' && (
          <div className="space-y-4">
            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-[#F8FAFF]/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar por marca o título..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#F8FAFF]/15 bg-[#111329]/85 text-sm"
              />
            </div>

            <div className="rounded-2xl border border-[#F8FAFF]/12 bg-[#111329]/80 backdrop-blur-md overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#F8FAFF]/10 text-xs text-[#F8FAFF]/60">
                    <th className="py-3.5 px-4 font-medium">Jingle</th>
                    <th className="py-3.5 px-4 font-medium">Marca</th>
                    <th className="py-3.5 px-4 font-medium">Estilo / Voz</th>
                    <th className="py-3.5 px-4 font-medium">Fecha</th>
                    <th className="py-3.5 px-4 font-medium">Estado compra</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F8FAFF]/10">
                  {filteredSongs.map((s) => (
                    <tr key={s.id} className="hover:bg-[#F8FAFF]/[0.03]">
                      <td className="py-3.5 px-4 font-medium">{s.title}</td>
                      <td className="py-3.5 px-4 text-[#F8FAFF]/80">{s.brandName}</td>
                      <td className="py-3.5 px-4 text-xs text-[#F8FAFF]/70">
                        {s.musicStyle} · {s.voiceType}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#F8FAFF]/65">
                        {formatDate(s.createdAt)}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium">
                        {s.isUnlocked ? (
                          <span className="text-emerald-300">Desbloqueado</span>
                        ) : (
                          <span className="text-[#8B5CF6]">Vista previa 50s</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredSongs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-sm text-[#F8FAFF]/60">
                        No hay jingles que coincidan con la búsqueda.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB: ORDERS & PAYMENTS */}
        {tab === 'orders' && (
          <div className="space-y-8">
            <div className="rounded-2xl border border-[#F8FAFF]/12 bg-[#111329]/80 backdrop-blur-md overflow-x-auto">
              <div className="px-6 py-4 border-b border-[#F8FAFF]/10">
                <h2 className="font-display text-lg font-semibold">Órdenes registradas</h2>
              </div>
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#F8FAFF]/10 text-xs text-[#F8FAFF]/60">
                    <th className="py-3 px-4 font-medium">Buy Order</th>
                    <th className="py-3 px-4 font-medium">Marca / Jingle</th>
                    <th className="py-3 px-4 font-medium text-right">Monto</th>
                    <th className="py-3 px-4 font-medium">Estado</th>
                    <th className="py-3 px-4 font-medium">Fecha</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F8FAFF]/10">
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-3 px-4 font-mono text-xs">{o.buyOrder}</td>
                      <td className="py-3 px-4">
                        {o.brandName} · <span className="text-[#F8FAFF]/70">{o.songTitle}</span>
                      </td>
                      <td className="py-3 px-4 font-mono text-right">
                        ${o.amount.toLocaleString('es-CL')}
                      </td>
                      <td className="py-3 px-4 text-xs capitalize">{o.status}</td>
                      <td className="py-3 px-4 text-xs text-[#F8FAFF]/65">
                        {formatDate(o.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-2xl border border-[#F8FAFF]/12 bg-[#111329]/80 backdrop-blur-md overflow-x-auto">
              <div className="px-6 py-4 border-b border-[#F8FAFF]/10">
                <h2 className="font-display text-lg font-semibold">Pagos confirmados Webpay</h2>
              </div>
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#F8FAFF]/10 text-xs text-[#F8FAFF]/60">
                    <th className="py-3 px-4 font-medium">Orden</th>
                    <th className="py-3 px-4 font-medium">Autorización</th>
                    <th className="py-3 px-4 font-medium">Tarjeta</th>
                    <th className="py-3 px-4 font-medium text-right">Monto</th>
                    <th className="py-3 px-4 font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F8FAFF]/10">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 px-4 font-mono text-xs">{p.buyOrder}</td>
                      <td className="py-3 px-4 font-mono text-xs">{p.authorizationCode}</td>
                      <td className="py-3 px-4 font-mono text-xs">
                        {p.cardLast4 ? `**** ${p.cardLast4}` : '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-right">
                        ${p.amount.toLocaleString('es-CL')}
                      </td>
                      <td className="py-3 px-4 text-xs text-emerald-300">{p.status}</td>
                    </tr>
                  ))}
                  {payments.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-xs text-[#F8FAFF]/60">
                        Sin pagos confirmados aún.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB: TECHNICAL */}
        {tab === 'technical' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="rounded-2xl border border-[#F8FAFF]/12 bg-[#111329]/80 p-6">
                <div className="text-xs text-[#F8FAFF]/60 mb-1">Proveedor Musical IA</div>
                <div className="font-display text-lg font-semibold mb-2">
                  {techStatus?.musicProvider.name || settings.musicProvider}
                </div>
                <div className="text-xs text-[#F8FAFF]/75 mb-3">
                  Modelos: {techStatus?.musicProvider.models.join(', ') || 'ai-music-api/generate, internal:V6, gemini-4-hydrogen'}
                </div>
                <div className="space-y-1 text-xs font-medium">
                  <div>
                    {techStatus?.musicProvider.kieConfigured ? (
                      <span className="text-emerald-300">KIE_API_KEY activa en servidor</span>
                    ) : (
                      <span className="text-amber-300">Configurar KIE_API_KEY en Secretos</span>
                    )}
                  </div>
                  <div>
                    {techStatus?.musicProvider.geminiConfigured ? (
                      <span className="text-emerald-300">GEMINI_API_KEY activa (letras)</span>
                    ) : (
                      <span className="text-[#F8FAFF]/60">GEMINI_API_KEY opcional (letras)</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[#F8FAFF]/12 bg-[#111329]/80 p-6">
                <div className="text-xs text-[#F8FAFF]/60 mb-1">Transbank Webpay Plus</div>
                <div className="font-display text-lg font-semibold mb-2 capitalize">
                  Entorno: {techStatus?.webpay.environment || settings.webpayEnvironment}
                </div>
                <div className="text-xs text-[#F8FAFF]/75 mb-3">
                  Credenciales de producción en servidor:{' '}
                  {techStatus?.webpay.productionCredentialsPresent ? 'Presentes' : 'No configuradas (usando Integración oficial)'}
                </div>
              </div>

              <div className="rounded-2xl border border-[#F8FAFF]/12 bg-[#111329]/80 p-6">
                <div className="text-xs text-[#F8FAFF]/60 mb-1">Firebase & Firestore</div>
                <div className="font-display text-lg font-semibold mb-2">
                  {techStatus?.firebase.projectId || 'Conectado'}
                </div>
                <div className="text-xs font-mono text-[#F8FAFF]/65 break-all">
                  DB: {techStatus?.firebase.firestoreDatabaseId || '—'}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[#F8FAFF]/12 bg-[#111329]/80 p-6 space-y-5">
              <h2 className="font-display text-lg font-semibold">Parámetros públicos seguros</h2>
              <p className="text-xs text-[#F8FAFF]/65">
                Las claves secretas (KIE_API_KEY, GEMINI_API_KEY, WEBPAY_COMMERCE_CODE y
                WEBPAY_API_KEY) se mantienen exclusivamente en variables de entorno del backend y
                nunca se guardan en Firestore.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#F8FAFF]/75 mb-2">
                    Motor de generación musical
                  </label>
                  <select
                    value={settings.musicProvider}
                    onChange={(e) => setSettings({ ...settings, musicProvider: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-[#F8FAFF]/15 bg-[#111329] text-sm"
                  >
                    <option value="Kie.ai ai-music-api/generate (V6)">
                      Kie.ai ai-music-api/generate (Modelo V6)
                    </option>
                    <option value="Google Lyria Pro (lyria-3-pro-preview)">
                      Google Lyria Pro (lyria-3-pro-preview)
                    </option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#F8FAFF]/75 mb-2">
                    Modo de Webpay Plus
                  </label>
                  <select
                    value={settings.webpayEnvironment}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        webpayEnvironment: e.target.value as 'integration' | 'production',
                      })
                    }
                    className="w-full px-4 py-2.5 rounded-xl border border-[#F8FAFF]/15 bg-[#111329] text-sm"
                  >
                    <option value="integration">Integración (Pruebas Transbank)</option>
                    <option value="production">Producción (Requiere credenciales en servidor)</option>
                  </select>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleSaveSettings()}
                disabled={savingSettings}
                className="px-5 py-2.5 rounded-xl bg-[#6366F1] hover:bg-[#4338CA] text-sm font-semibold cursor-pointer"
              >
                Guardar configuración técnica
              </button>
            </div>

            <div className="rounded-2xl border border-[#F8FAFF]/12 bg-[#111329]/80 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-semibold">
                    Prueba mínima real Kie.ai (V6)
                  </h2>
                  <p className="text-xs text-[#F8FAFF]/65 mt-1">
                    Envía el payload mínimo oficial (custom_mode: false, model: V6) a POST
                    https://api.kie.ai/api/v1/jobs/createTask y muestra el código HTTP y JSON exacto.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRunKieMinimalTest()}
                  disabled={testingKie}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#4338CA] to-[#8B5CF6] hover:brightness-110 text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {testingKie ? 'Probando Kie.ai...' : 'Ejecutar prueba mínima Kie.ai'}
                </button>
              </div>

              {kieTestResult && (
                <div className="space-y-3 rounded-xl border border-[#F8FAFF]/15 bg-[#090B1A] p-4 text-xs font-mono">
                  {kieTestResult.error ? (
                    <div className="text-red-300 break-words">{kieTestResult.error}</div>
                  ) : (
                    <>
                      <div className="flex flex-wrap gap-4">
                        <span>
                          HTTP Status:{' '}
                          <strong
                            className={
                              kieTestResult.ok ? 'text-emerald-300' : 'text-red-300'
                            }
                          >
                            {kieTestResult.httpStatus ?? '—'}
                          </strong>
                        </span>
                        <span>
                          taskId:{' '}
                          <strong
                            className={
                              kieTestResult.taskId ? 'text-emerald-300' : 'text-amber-300'
                            }
                          >
                            {kieTestResult.taskId || '(no devuelto)'}
                          </strong>
                        </span>
                      </div>
                      <div>
                        <div className="text-[#F8FAFF]/60 mb-1">Payload enviado:</div>
                        <pre className="whitespace-pre-wrap break-all text-[#F8FAFF]/85">
                          {JSON.stringify(kieTestResult.payload, null, 2)}
                        </pre>
                      </div>
                      <div>
                        <div className="text-[#F8FAFF]/60 mb-1">Respuesta completa de Kie.ai:</div>
                        <pre className="whitespace-pre-wrap break-all text-[#F8FAFF]/90">
                          {typeof kieTestResult.response === 'string'
                            ? kieTestResult.response
                            : JSON.stringify(kieTestResult.response, null, 2)}
                        </pre>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

createRoot(document.getElementById('admin-root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <AdminApp />
    </ErrorBoundary>
  </StrictMode>,
);
