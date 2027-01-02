import React, {useEffect} from 'react';
import {Image, Linking, ScrollView, StyleSheet, Text, View} from 'react-native';
import {PrimaryButton} from '../components/PrimaryButton';
import {countSponsor, type SponsorAd} from '../sponsor';
import {colors, radius, type} from '../theme';

interface Props {
  ad: SponsorAd;
  onClose: () => void;
}

/** An ad sold by the owner. It can be closed at once and opens only on a tap. */
export function SponsorScreen({ad, onClose}: Props) {
  useEffect(() => countSponsor(ad, 'view'), [ad]);

  const open = () => {
    countSponsor(ad, 'tap');
    Linking.openURL(ad.link_url).catch(() => undefined);
    onClose();
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.top}>
        <Text style={styles.label}>Sponsored · {ad.advertiser}</Text>
        <PrimaryButton label="Close ad" variant="dark" small onPress={onClose} />
      </View>
      {ad.image_url ? (
        <Image
          source={{uri: ad.image_url}}
          style={styles.image}
          resizeMode="contain"
          accessibilityLabel={`Ad from ${ad.advertiser}`}
        />
      ) : null}
      <Text style={styles.headline}>{ad.headline}</Text>
      {ad.body ? <Text style={styles.body}>{ad.body}</Text> : null}
      <PrimaryButton
        label={ad.button_label}
        onPress={open}
        style={styles.button}
        accessibilityHint="Opens the advertiser's website"
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {flexGrow: 1, padding: 20, paddingBottom: 44},
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 18,
  },
  label: {...type.small, flex: 1, color: colors.muted},
  image: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    marginBottom: 20,
  },
  headline: {...type.h1},
  body: {...type.body, marginTop: 10},
  button: {marginTop: 22},
});
