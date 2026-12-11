/**
 * The ways the rider's own company takes money.
 *
 * Online (Razorpay) payment keeps whatever button the screen already has; UPI,
 * cash and card send the company a claim that an admin confirms.
 */
import React, { useCallback, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Linking } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Spinner } from './Spinner';
import { clientAppRepository } from '../services';
import { copyToClipboard } from '../lib/clipboard';
import { upiPayUrl } from '../lib/upi';
import { notifyError } from '../lib/confirm';
import { ApiError } from '../lib/ApiError';
import { COLORS } from '../constants/theme';
import { useT, type CopyKey } from '../i18n';
import type {
  ApiPaymentClaim, ApiPaymentMethods, OfflinePaymentMethod, PaymentClaimTarget,
} from '../types/api';

export type PayMethod = 'razorpay' | OfflinePaymentMethod;

// Until the company's choices arrive, the screen behaves as it always has. The
// server refuses a method that is off, whatever the app shows.
const ONLINE_ONLY: ApiPaymentMethods = {
  razorpay: true, upi: false, cash: false, card: false, upi_id: null, upi_payee_name: null,
};

const METHOD_LABEL: Record<PayMethod, CopyKey> = {
  razorpay: 'pay.method.razorpay',
  upi: 'pay.method.upi',
  cash: 'pay.method.cash',
  card: 'pay.method.card',
};

const rupees = (n: number) => `₹${n.toFixed(2)}`;

/** The enabled methods, the one picked, and this rider's recent claims. */
export function usePaymentMethods() {
  const [settings, setSettings] = useState<ApiPaymentMethods>(ONLINE_ONLY);
  const [claims, setClaims] = useState<ApiPaymentClaim[]>([]);
  const [picked, setPicked] = useState<PayMethod | null>(null);

  const reload = useCallback(() => {
    clientAppRepository.paymentMethods().then(setSettings).catch(() => undefined);
    clientAppRepository.myPaymentClaims().then(setClaims).catch(() => undefined);
  }, []);
  // On focus, so an admin's decision shows when the rider comes back.
  useFocusEffect(useCallback(() => { reload(); }, [reload]));

  const available = (['razorpay', 'upi', 'cash', 'card'] as const).filter((m) => settings[m]);
  const method: PayMethod = picked && available.includes(picked) ? picked : available[0] ?? 'razorpay';

  return { settings, claims, available, method, setMethod: setPicked, reload };
}

export const MethodChips: React.FC<{
  available: readonly PayMethod[];
  method: PayMethod;
  onChange: (method: PayMethod) => void;
}> = ({ available, method, onChange }) => {
  const { t } = useT();
  if (available.length < 2) return null;
  return (
    <View>
      <Text style={{ color: COLORS.textSecondary }} className="text-[11px] font-bold mb-2">
        {t('pay.chooseMethod')}
      </Text>
      <View className="flex-row flex-wrap" style={{ gap: 8 }}>
        {available.map((m) => {
          const selected = m === method;
          return (
            <TouchableOpacity
              key={m}
              onPress={() => onChange(m)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              className="rounded-full border px-4 py-2"
              style={{
                borderColor: selected ? COLORS.primary : COLORS.border,
                backgroundColor: selected ? COLORS.primary + '12' : COLORS.card,
              }}
            >
              <Text style={{ color: selected ? COLORS.primary : COLORS.textPrimary }} className="text-xs font-bold">
                {t(METHOD_LABEL[m])}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

/** What to do for UPI, cash or card, and the button that tells the company. */
export const OfflinePayPanel: React.FC<{
  method: OfflinePaymentMethod;
  settings: ApiPaymentMethods;
  amount: number;
  /** Asked only when the rider confirms: some bills are raised at that moment. */
  resolveTarget: () => PaymentClaimTarget | Promise<PaymentClaimTarget>;
  onSent: (claim: ApiPaymentClaim) => void;
  disabled?: boolean;
}> = ({ method, settings, amount, resolveTarget, onSent, disabled }) => {
  const { t } = useT();
  const [reference, setReference] = useState('');
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openUpi = async () => {
    if (!settings.upi_id) return;
    try {
      await Linking.openURL(upiPayUrl(settings.upi_id, settings.upi_payee_name, amount));
    } catch {
      notifyError(t('pay.method.upi'), t('pay.upi.noApp'));
    }
  };

  const send = async () => {
    setSending(true);
    setError(null);
    try {
      const target = await resolveTarget();
      const claim = await clientAppRepository.submitPaymentClaim({
        ...target,
        method,
        reference: method === 'upi' ? reference.trim() || undefined : undefined,
      });
      onSent(claim);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('pay.claim.failed'));
    } finally {
      setSending(false);
    }
  };

  const blocked = sending || !!disabled;

  return (
    <View className="rounded-2xl border p-4" style={{ backgroundColor: COLORS.card, borderColor: COLORS.border, gap: 10 }}>
      {method === 'upi' ? (
        <>
          <Text style={{ color: COLORS.textSecondary }} className="text-xs font-medium">
            {t('pay.upi.to', { amount: rupees(amount) })}
          </Text>
          <View className="flex-row items-center justify-between" style={{ gap: 8 }}>
            <Text selectable style={{ color: COLORS.textPrimary }} className="flex-1 text-sm font-extrabold">
              {settings.upi_id}
            </Text>
            <TouchableOpacity
              onPress={() => void copyToClipboard(settings.upi_id ?? '').then(setCopied)}
              accessibilityRole="button"
              className="rounded-lg border px-3 py-1.5"
              style={{ borderColor: COLORS.border }}
            >
              <Text style={{ color: COLORS.primary }} className="text-xs font-bold">
                {t(copied ? 'pay.upi.copied' : 'pay.upi.copy')}
              </Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity
            onPress={() => void openUpi()}
            disabled={blocked}
            accessibilityRole="button"
            className="rounded-xl items-center py-3"
            style={{ backgroundColor: COLORS.primary + '12', opacity: blocked ? 0.5 : 1 }}
          >
            <Text style={{ color: COLORS.primary }} className="text-xs font-bold">{t('pay.upi.open')}</Text>
          </TouchableOpacity>
          <TextInput
            value={reference}
            onChangeText={setReference}
            placeholder={t('pay.upi.reference')}
            placeholderTextColor={COLORS.textSecondary}
            maxLength={60}
            className="rounded-xl border px-3 py-2.5 text-sm"
            style={{ borderColor: COLORS.border, color: COLORS.textPrimary }}
          />
        </>
      ) : (
        <Text style={{ color: COLORS.textSecondary }} className="text-xs font-medium">
          {t(method === 'cash' ? 'pay.cash.body' : 'pay.card.body', { amount: rupees(amount) })}
        </Text>
      )}
      <TouchableOpacity
        onPress={() => void send()}
        disabled={blocked}
        accessibilityRole="button"
        className="rounded-xl items-center justify-center py-3.5"
        style={{ backgroundColor: COLORS.primary, opacity: blocked ? 0.6 : 1 }}
      >
        {sending ? (
          <Spinner size={16} color="#FFF" />
        ) : (
          <Text className="text-white text-sm font-bold">
            {t(method === 'upi' ? 'pay.upi.done' : 'pay.hub.confirm')}
          </Text>
        )}
      </TouchableOpacity>
      {error ? (
        <Text style={{ color: COLORS.danger }} className="text-xs font-semibold text-center">{error}</Text>
      ) : null}
    </View>
  );
};

/**
 * Wraps a screen's own online-pay button. `children` is that button; it shows
 * only when online payment is on and picked.
 */
export const PayMethods: React.FC<{
  amount: number;
  invoiceId?: string | null;
  bookingId?: string | null;
  /** Needed when there is no bill or booking id yet. */
  resolveTarget?: () => Promise<PaymentClaimTarget>;
  onSent?: () => void;
  children: React.ReactNode;
}> = ({ amount, invoiceId, bookingId, resolveTarget, onSent, children }) => {
  const { t } = useT();
  const { settings, claims, available, method, setMethod, reload } = usePaymentMethods();

  // Newest first, so this is where this payment stands now.
  const claim = claims.find((c) =>
    (!!invoiceId && c.invoice_id === invoiceId) || (!!bookingId && c.booking_id === bookingId));

  // Nothing else is offered while one is being checked: paying again would
  // charge the rider twice.
  if (claim?.status === 'pending') {
    return (
      <View className="rounded-2xl p-4" style={{ backgroundColor: COLORS.warning + '14' }}>
        <Text style={{ color: COLORS.textPrimary }} className="text-xs font-bold text-center">
          {t('pay.claim.pending', { amount: rupees(claim.amount) })}
        </Text>
      </View>
    );
  }

  const target = async (): Promise<PaymentClaimTarget> => {
    if (resolveTarget) return resolveTarget();
    if (invoiceId) return { invoice_id: invoiceId };
    return { booking_id: bookingId as string };
  };

  return (
    <View style={{ gap: 10 }}>
      {claim?.status === 'rejected' ? (
        <Text style={{ color: COLORS.danger }} className="text-xs font-bold text-center">
          {t('pay.claim.rejected', { reason: claim.reject_reason ?? '' })}
        </Text>
      ) : null}
      <MethodChips available={available} method={method} onChange={setMethod} />
      {method === 'razorpay' ? children : (
        <OfflinePayPanel
          method={method}
          settings={settings}
          amount={amount}
          resolveTarget={target}
          onSent={() => { reload(); onSent?.(); }}
        />
      )}
    </View>
  );
};
