import { doc, getDoc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, type SongRecord } from './firebase';

export interface CreateWebpayOrderResponse {
  orderId: string;
  buyOrder: string;
  amount: number;
  discountApplied: number;
  promotionCode: string;
  webpayUrl: string;
  webpayToken: string;
  environment: 'integration' | 'production';
}

export interface ServerOrderStatusResponse {
  order: {
    id: string;
    buyOrder: string;
    userId: string;
    songId: string;
    brandName: string;
    songTitle: string;
    amount: number;
    discountApplied: number;
    promotionCode: string;
    status: 'pending' | 'paid' | 'failed' | 'cancelled';
    webpayToken: string;
    authorizationCode: string | null;
    cardLast4: string | null;
    paymentTypeCode: string | null;
    receiptSignature: string | null;
    createdAt: string;
    updatedAt: string;
  };
  songUnlocked: boolean;
}

export async function initiateWebpayCheckout(
  song: SongRecord,
  promotionCode: string,
): Promise<CreateWebpayOrderResponse> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Debes iniciar sesión con Google para iniciar la compra.');
  }

  const idToken = await user.getIdToken();
  const res = await fetch('/api/payments/webpay/create', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      songId: song.id,
      promotionCode: promotionCode.trim(),
    }),
  });

  const data = (await res.json()) as Partial<CreateWebpayOrderResponse> & {
    error?: string;
  };
  if (!res.ok || !data.orderId || !data.webpayUrl || !data.webpayToken) {
    throw new Error(data.error || 'No se pudo iniciar la transacción en Webpay Plus.');
  }

  const orderPath = `orders/${data.orderId}`;
  try {
    await setDoc(doc(db, 'orders', data.orderId), {
      id: data.orderId,
      buyOrder: data.buyOrder,
      userId: user.uid,
      songId: song.id,
      brandName: song.brandName.slice(0, 120),
      songTitle: song.title.slice(0, 160),
      amount: data.amount,
      currency: 'CLP',
      discountApplied: data.discountApplied ?? 0,
      promotionCode: (data.promotionCode || '').slice(0, 40),
      status: 'pending',
      webpayToken: data.webpayToken.slice(0, 128),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, orderPath);
  }

  return data as CreateWebpayOrderResponse;
}

export function submitWebpayRedirectForm(webpayUrl: string, tokenWs: string): void {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = webpayUrl;
  // Use _top so Transbank checkout works cleanly when embedded inside an iframe
  form.target = '_top';

  const input = document.createElement('input');
  input.type = 'hidden';
  input.name = 'token_ws';
  input.value = tokenWs;
  form.appendChild(input);

  document.body.appendChild(form);
  form.submit();
}

export async function verifyAndSyncOrderStatus(
  orderId: string,
): Promise<ServerOrderStatusResponse> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Debes iniciar sesión para consultar el estado de la compra.');
  }
  const idToken = await user.getIdToken();
  const res = await fetch(`/api/payments/webpay/status/${encodeURIComponent(orderId)}`, {
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  const data = (await res.json()) as Partial<ServerOrderStatusResponse> & {
    error?: string;
  };
  if (!res.ok || !data.order) {
    throw new Error(data.error || 'No se pudo consultar el estado de la orden.');
  }

  const order = data.order;

  // Atomically sync verified payment + paid order + unlocked song in Firestore
  if (order.status === 'paid' && order.receiptSignature && order.authorizationCode) {
    try {
      const paymentRef = doc(db, 'payments', order.id);
      const paymentSnap = await getDoc(paymentRef);
      if (!paymentSnap.exists()) {
        const batch = writeBatch(db);
        batch.set(paymentRef, {
          id: order.id,
          orderId: order.id,
          songId: order.songId,
          userId: user.uid,
          buyOrder: order.buyOrder,
          amount: order.amount,
          authorizationCode: order.authorizationCode.slice(0, 64),
          cardLast4: (order.cardLast4 || '').slice(0, 8),
          paymentTypeCode: (order.paymentTypeCode || '').slice(0, 16),
          status: 'AUTHORIZED',
          receiptSignature: order.receiptSignature.slice(0, 256),
          createdAt: serverTimestamp(),
        });

        const orderRef = doc(db, 'orders', order.id);
        const orderSnap = await getDoc(orderRef);
        if (orderSnap.exists() && orderSnap.data()?.status === 'pending') {
          batch.update(orderRef, {
            status: 'paid',
            updatedAt: serverTimestamp(),
          });
        }

        const songRef = doc(db, 'songs', order.songId);
        const songSnap = await getDoc(songRef);
        if (songSnap.exists() && songSnap.data()?.isUnlocked === false) {
          batch.update(songRef, {
            isUnlocked: true,
            unlockedOrderId: order.id,
            updatedAt: serverTimestamp(),
          });
        }

        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `payments/${order.id}`);
    }
  } else if (order.status === 'cancelled' || order.status === 'failed') {
    try {
      const orderRef = doc(db, 'orders', order.id);
      const orderSnap = await getDoc(orderRef);
      if (orderSnap.exists() && orderSnap.data()?.status === 'pending') {
        await setDoc(
          orderRef,
          {
            status: order.status,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  }

  return data as ServerOrderStatusResponse;
}
