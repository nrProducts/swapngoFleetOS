import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, Linking, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MapPin, Navigation } from 'lucide-react-native';
import { AppShell } from '../components/AppShell';
import { PageScroll } from '../components/ui/PageScroll';
import { SkeletonList } from '../components/ui/Skeleton';
import { ErrorState } from '../components/ui/ErrorState';
import { EmptyState } from '../components/ui/EmptyState';
import { pullToRefresh, useRefresh } from '../components/ui/PullToRefresh';
import { bookingRepository } from '../services';
import { ApiError } from '../lib/ApiError';
import { buildMapsUrl, buildWebMapsUrl } from '../lib/maps';
import { notifyError } from '../lib/confirm';
import { COLORS } from '../constants/theme';
import type { ApiHub } from '../types/api';
import { useT } from '../i18n';

/** The pickup hubs of the rider's own rental company. Reached from Profile. */
export default function HubsScreen() {
  const insets = useSafeAreaInsets();
  const { t } = useT();
  const [hubs, setHubs] = useState<ApiHub[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = (background = false) => {
    if (!background) setLoading(true);
    setError(null);
    return bookingRepository
      .stations()
      .then(setHubs)
      .catch((err) => setError(err instanceof ApiError ? err.message : t('hubs.loadFailed')))
      .finally(() => setLoading(false));
  };

  const { refreshing, onRefresh } = useRefresh(() => load(true));

  useEffect(() => {
    load();
  }, []);

  const directions = async ({ lat, lng }: ApiHub) => {
    const url = buildMapsUrl(lat, lng, Platform.OS === 'android' ? 'android' : 'ios');
    try {
      const canOpen = await Linking.canOpenURL(url);
      await Linking.openURL(canOpen ? url : buildWebMapsUrl(lat, lng));
    } catch {
      notifyError(t('booking.error.maps.title'), t('booking.error.maps.message'));
    }
  };

  return (
    <AppShell title={t('hubs.title')}>
      {loading ? (
        <View className="px-5 pt-5"><SkeletonList count={3} /></View>
      ) : error ? (
        <ErrorState message={error} onRetry={() => load()} />
      ) : hubs.length === 0 ? (
        <EmptyState icon={MapPin} title={t('hubs.empty.title')} subtitle={t('hubs.empty.subtitle')} />
      ) : (
        <PageScroll
          contentContainerStyle={{ paddingBottom: insets.bottom + 28 }}
          refreshControl={pullToRefresh(refreshing, onRefresh)}
        >
          <View className="gap-3">
            {hubs.map((hub) => (
              <View
                key={hub.id}
                className="rounded-2xl p-5 border"
                style={{ backgroundColor: COLORS.card, borderColor: COLORS.border }}
              >
                <View className="flex-row items-start">
                  <MapPin size={16} color={COLORS.primary} />
                  <View className="flex-1 ml-3">
                    <Text style={{ color: COLORS.textPrimary }} className="text-sm font-bold">{hub.name}</Text>
                    {hub.address_line || hub.city ? (
                      <Text style={{ color: COLORS.textSecondary }} className="text-xs font-medium mt-1">
                        {[hub.address_line, hub.city].filter(Boolean).join(', ')}
                      </Text>
                    ) : null}
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() => void directions(hub)}
                  accessibilityRole="button"
                  className="flex-row items-center justify-center rounded-xl py-2 mt-3"
                  style={{ backgroundColor: COLORS.primary + '12' }}
                >
                  <Navigation size={13} color={COLORS.primary} />
                  <Text style={{ color: COLORS.primary }} className="text-xs font-bold ml-1.5">{t('booking.getDirections')}</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        </PageScroll>
      )}
    </AppShell>
  );
}
