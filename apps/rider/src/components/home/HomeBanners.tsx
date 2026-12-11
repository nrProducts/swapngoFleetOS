/** The rider's company's own pictures on Home. Shows nothing when it has none. */
import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { clientAppRepository } from '../../services';
import { COLORS } from '../../constants/theme';
import type { ApiHomeBanner } from '../../types/api';

export const HomeBanners: React.FC = () => {
  const [banners, setBanners] = useState<ApiHomeBanner[]>([]);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    clientAppRepository.homeBanners().then(setBanners).catch(() => undefined);
  }, []);

  if (!banners.length) return null;

  return (
    <View className="mb-5" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
        {banners.map((banner) => (
          <Image
            key={banner.slot}
            source={{ uri: banner.url }}
            contentFit="cover"
            accessibilityIgnoresInvertColors
            style={{ width, aspectRatio: 2, borderRadius: 16, backgroundColor: COLORS.border }}
          />
        ))}
      </ScrollView>
    </View>
  );
};
